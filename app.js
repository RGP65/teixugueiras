'use strict';
const $=id=>document.getElementById(id);
const V3='https://www.googleapis.com/drive/v3/',API=V3+'files',UP='https://www.googleapis.com/upload/drive/v3/files';
const GA='application/vnd.google-apps.',FOLDER=GA+'folder',LINK=GA+'shortcut';
const ESN=new Intl.Collator('es',{numeric:true});
const FIELDS='id,name,mimeType,description,modifiedTime,createdTime,size,md5Checksum,parents,starred,thumbnailLink,webViewLink,shared,ownedByMe,owners(displayName,emailAddress),lastModifyingUser(displayName),permissionIds,folderColorRgb,explicitlyTrashed,appProperties,imageMediaMetadata(width,height,time,cameraModel),videoMediaMetadata(width,height,durationMillis),shortcutDetails(targetId,targetMimeType)';
const PC=location.hostname=='localhost';
// En Android la voz funciona distinto: el micrófono solo lo puede usar un proceso a la vez, así que no se mide el sonido ni se elige micrófono
const DROID=/Android/i.test(navigator.userAgent),DEV=DROID?'móvil':'PC';
const OFFICE='application/vnd.openxmlformats-officedocument.';
// Documentos de Google que se pueden exportar, y su formato de Office
const EXPORT={document:['docx',OFFICE+'wordprocessingml.document','Word'],spreadsheet:['xlsx',OFFICE+'spreadsheetml.sheet','Excel'],presentation:['pptx',OFFICE+'presentationml.presentation','PowerPoint'],drawing:['png','image/png','imagen PNG']};
const PAGE=300,CHUNK=8*1024*1024,BIG=150*1024*1024;

let cfg={};try{cfg=JSON.parse(localStorage.cfg||'{}')}catch(e){}
/* Identificador público de la app en Google: no es una clave. Ni él ni la carpeta se pueden cambiar desde la app: lo que hubiera guardado de antes se descarta */
const CLIENT='960426332737-jslhdorlr9i0ooqv4eiife2pftu058rm.apps.googleusercontent.com';cfg.client=CLIENT;cfg.root='';
let token='',expires=0,waiting=null,me=null,root=null;
/* Carpeta de trabajo: si en Mi unidad hay una carpeta con este nombre, la app se abre en ella y todo se busca solo dentro.
   El resto de carpetas de Mi unidad quedan como enlaces en el lateral. */
const HOME='edificio';let base=null,links=[],dirs_=[],dirAt=0;
const scoped=()=>!!cfg.root||!!base;
const OUT={id:'',name:'Otras carpetas',view:()=>go([root])};
let stack=[],mode='',current=null,seq=0,tree=null;
let hist=[],pos=-1,replay=false;
let shown=[],sel=new Map(),anchor=-1,focusOn=null,clip=null,busy='',stop=false,lastUndo=null;

const saveCfg=()=>{localStorage.cfg=JSON.stringify(cfg)};
const here=()=>stack[stack.length-1];
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const fold=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const isDir=f=>f.mimeType==FOLDER;
const pathOf=f=>f.trail?f.trail.slice(1).map(s=>s.name+'/').join(''):f.path||'';
const size=n=>{n=+n||0;const u=['B','KB','MB','GB','TB'];let i=0;while(n>=1024&&i<4){n/=1024;i++}return n.toLocaleString('es',{maximumFractionDigits:i?1:0})+' '+u[i]};
const count=(n,one,many)=>n.toLocaleString('es')+' '+(n==1?one:many);
const when=d=>d?new Date(d).toLocaleString('es',{dateStyle:'medium',timeStyle:'short'}):'';
const wide=()=>innerWidth>760;
function el(tag,props={},...kids){const e=Object.assign(document.createElement(tag),props);e.append(...kids.filter(k=>k!=null));return e}
const guard=f=>async(...a)=>{try{await f(...a)}catch(e){if(e.name!='AbortError')toast('No se pudo completar: '+e.message)}};
const online=()=>{if(!root)throw Error('pulsa Conectar')};

/* ---------- Iconos ---------- */
const P={
  folder:'<path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h4l2 2.5h9A1.5 1.5 0 0 1 21 9v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18z"/>',
  file:'<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/>',doc:'<path d="M6 3h8l4 4v14H6z"/><path d="M9 11h6M9 14h6M9 17h4"/>',
  sheet:'<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 9.5h16M4 15h16M10 4v16"/>',slides:'<rect x="3" y="5" width="18" height="12" rx="2"/><path d="M12 17v3M8 20h8"/>',
  pdf:'<path d="M6 3h8l4 4v14H6z"/><path d="M9 17c3-2 4-6 3-8s-2 3 4 6"/>',image:'<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m4 18 5-4 3 2 4-4 5 5"/>',
  video:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m10 9 5 3-5 3z"/>',audio:'<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.500" cy="16" r="2.5"/>',
  zip:'<path d="M6 3h12v18H6z"/><path d="M12 3v2m0 2v2m0 2v2m-1.500 2h3v3h-3z"/>',code:'<path d="m8 8-4 4 4 4m8-8 4 4-4 4m-3-10-2 12"/>',
  menu:'<path d="M4 7h16M4 12h16M4 17h16"/>',left:'<path d="m14 6-6 6 6 6"/>',right:'<path d="m10 6 6 6-6 6"/>',up:'<path d="M12 19V6m-6 6 6-6 6 6"/>',plus:'<path d="M12 5v14M5 12h14"/>',
  arrow:'<path d="M5 12h14M13 6l6 6-6 6"/>',
  sound:'<path d="M4 10v4h4l5 4V6l-5 4zM16.500 9a4 4 0 0 1 0 6M19 6.500a8 8 0 0 1 0 11"/>',
  check:'<path d="m5 12.500 4.500 4.500L19 7.500"/>',
  power:'<path d="M12 3v9M6.500 6.800a8 8 0 1 0 11 0"/>',
  speed:'<path d="M4 17a8.500 8.500 0 1 1 16 0"/><path d="m12 15 4-5"/>',
  camera:'<path d="M4 8h3.500L9 5.500h6L16.500 8H20v11H4z"/><circle cx="12" cy="13" r="3.500"/>',
  mic:'<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.500 11a6.500 6.500 0 0 0 13 0M12 17.500V21M9 21h6"/>',
  search:'<circle cx="11" cy="11" r="6.500"/><path d="m16 16 4 4"/>',grid:'<rect x="4" y="4" width="6.500" height="6.500" rx="1"/><rect x="13.500" y="4" width="6.500" height="6.500" rx="1"/><rect x="4" y="13.500" width="6.500" height="6.500" rx="1"/><rect x="13.500" y="13.500" width="6.500" height="6.500" rx="1"/>',list:'<path d="M9 6h11M9 12h11M9 18h11M4 6h.1M4 12h.1M4 18h.1"/>',
  sort:'<path d="M7 5v14m-3-3 3 3 3-3M13 7h7M13 12h5M13 17h3"/>',info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.1"/>',dots:'<path d="M12 5.500h.1M12 12h.1M12 18.500h.1" stroke-width="3"/>',close:'<path d="m6 6 12 12M18 6 6 18"/>',
  mail:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/>',inbox:'<path d="M4 13 6.500 5h11L20 13v6H4zM4 13h5l1 2.500h4l1-2.500h5"/>',send:'<path d="M20 4 3.500 10.500l6.500 3 3 6.500zM20 4 10 13.500"/>',reply:'<path d="M10 6 4 11.500 10 17v-3.500c5 0 8 1 10 4.500 0-6-4-9.500-10-9.500z"/>',box:'<path d="M4 4h16v4H4zM5.500 8v12h13V8M10 12h4"/>',clip:'<path d="m8 12.500 6-6a3 3 0 0 1 4.300 4.300l-7.800 7.800a5 5 0 0 1-7-7L11 4"/>',
  home:'<path d="m4 11 8-7 8 7v9h-5v-6H9v6H4z"/>',clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.500 2"/>',star:'<path d="m12 3.500 2.600 5.400 5.900.800-4.300 4.100 1 5.900-5.200-2.800-5.200 2.800 1-5.900L3.500 9.700l5.900-.800z"/>',users:'<circle cx="9" cy="8.500" r="3.500"/><path d="M3 20c0-4 3-6 6-6s6 2 6 6M16 5.500a3.500 3.500 0 0 1 0 6.500M18 14.500c2 .800 3 2.800 3 5.500"/>',
  trash:'<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/>',offline:'<path d="M12 4v11m-4-4 4 4 4-4M5 20h14"/>',upload:'<path d="M12 16V5m-4 4 4-4 4 4M5 20h14"/>',gear:'<circle cx="12" cy="12" r="3"/><path d="M12 3v3m0 12v3M3 12h3m12 0h3M5.600 5.600l2.200 2.200m8.400 8.400 2.200 2.200m0-12.800-2.200 2.200m-8.400 8.400-2.200 2.200"/>',
  edit:'<path d="M5 19h4L19.500 8.500l-4-4L5 15z"/>',move:'<path d="M3 6.500A1.500 1.500 0 0 1 4.500 5h4l2 2.500h9A1.500 1.500 0 0 1 21 9v9a1.500 1.500 0 0 1-1.500 1.500h-15A1.500 1.500 0 0 1 3 18z"/><path d="M8 13.500h7m-3-3 3 3-3 3"/>',copy:'<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V4H4v12h4"/>',cut:'<circle cx="6" cy="18" r="2.500"/><circle cx="18" cy="18" r="2.500"/><path d="M8 16 17 4M16 16 7 4"/>',paste:'<path d="M8 5H5v16h14V5h-3"/><rect x="8" y="3" width="8" height="4" rx="1"/>',
  undo:'<path d="M8 5 4 9l4 4M4 9h10a5.500 5.500 0 0 1 0 11h-4"/>',link:'<path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1"/>',open:'<path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/>',history:'<path d="M4 5v5h5M4.500 10a8 8 0 1 1-.500 4M12 8v4l3 2"/>',pin:'<path d="M9 3h6l-1 7 4 3v2H6v-2l4-3zM12 15v6"/>',
  chart:'<path d="M5 20V10m5 10V4m5 16v-7m5 7V8"/>',twins:'<rect x="4" y="4" width="11" height="11" rx="2"/><rect x="9" y="9" width="11" height="11" rx="2"/>',big:'<path d="M4 20h16L12 5zM12 11v4"/>',broom:'<path d="M14 4 11 12M6 12h11l2 8H4z"/>',table:'<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 9.500h16M10 9.500V20"/>',shield:'<path d="M12 3 5 6v6c0 4.500 3 7.500 7 9 4-1.500 7-4.500 7-9V6z"/>',tidy:'<path d="M4 6h7M4 12h7M4 18h7M15 5h5v5h-5zM15 14h5v5h-5z"/>',
  pc:'<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M12 7v6m-2.500-2.500L12 13l2.500-2.500M8 20h8"/>',  minus:'<path d="M5 12h14"/>',turn:'<path d="M20 5v5h-5M19.500 10a8 8 0 1 0 .500 4"/>',play:'<path d="m8 5 11 7-11 7z"/>',share:'<circle cx="6" cy="12" r="2.500"/><circle cx="17.500" cy="6" r="2.500"/><circle cx="17.500" cy="18" r="2.500"/><path d="m8.300 10.800 7-3.600m-7 6 7 3.600"/>',refresh:'<path d="M20 5v5h-5M4 19v-5h5M5 9a8 8 0 0 1 14.500 1M19 15a8 8 0 0 1-14.500-1"/>',check:'<path d="m5 12.500 4.500 4.500L19 7.500"/>',full:'<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',key:'<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10h.1M11 10h.1M15 10h.1M8 14h8"/>',text:'<path d="M5 6V4h14v2M12 4v16M9 20h6"/>',paint:'<circle cx="12" cy="12" r="9"/><path d="M8 10h.1M12 8h.1M16 10h.1" stroke-width="3"/>'
};
function ic(n,cls=''){const s=document.createElementNS('http://www.w3.org/2000/svg','svg');s.setAttribute('viewBox','0 0 24 24');s.setAttribute('class','ic '+cls);s.setAttribute('aria-hidden','true');s.innerHTML=P[n]||P.file;return s}
const ib=(icon,label,fn,extra={})=>el('button',{className:'ib',title:label,ariaLabel:label,onclick:guard(fn),...extra},ic(icon));

/* ---------- Tipos de archivo ---------- */
const EXT={doc:'doc docx docm dot dotx odt rtf',sheet:'xls xlsx xlsm xlt xltx ods csv tsv',slides:'ppt pptx pptm pps ppsx pot potx odp',pdf:'pdf',zip:'zip rar 7z gz tar',image:'jpg jpeg png gif webp bmp svg avif heic heif tif tiff',video:'mp4 mkv mov avi webm m4v',audio:'mp3 wav ogg m4a flac aac opus weba',text:'txt md log ini cfg srt vtt',code:'js ts jsx tsx css html htm json xml yaml yml py java c h cpp cs php sh ps1 bat sql toml'};
const KIND={};for(const k in EXT)EXT[k].split(' ').forEach(e=>{KIND[e]=k});
const LOOK={folder:['folder','#72a8e8','Carpeta','Carpetas'],doc:['doc','#5b9bf0','Documento','Documentos'],sheet:['sheet','#46b37a','Hoja de cálculo','Hojas de cálculo'],slides:['slides','#eba53a','Presentación','Presentaciones'],pdf:['pdf','#e5695f','PDF','PDF'],zip:['zip','#b99a6b','Comprimido','Comprimidos'],image:['image','#c678dd','Imagen','Imágenes'],video:['video','#e06c9f','Vídeo','Vídeos'],audio:['audio','#38b6c9','Audio','Audio'],text:['doc','#93a5a0','Texto','Textos'],code:['code','#93a5a0','Código','Código'],other:['file','#93a5a0','Otro','Otros']};
const extOf=n=>{const i=n.lastIndexOf('.');return i>0?n.slice(i+1).toLowerCase():''};
const mimeOf=f=>f.mimeType==LINK?f.shortcutDetails?.targetMimeType||'':f.mimeType||'';
function look(f){
  const m=mimeOf(f);if(m==FOLDER)return'folder';
  if(m.startsWith(GA))return{document:'doc',spreadsheet:'sheet',presentation:'slides',drawing:'image'}[m.slice(GA.length)]||'other';
  if(m=='application/pdf')return'pdf';
  const a=m.split('/')[0];if(m!='image/vnd.dwg'&&['image','video','audio'].includes(a))return a;
  return KIND[extOf(f.name)]||(/word|opendocument.text|rtf/.test(m)?'doc':/excel|spreadsheet/.test(m)?'sheet':/powerpoint|presentation/.test(m)?'slides':/zip|compressed/.test(m)?'zip':/json|xml|javascript/.test(m)?'code':a=='text'?'text':'other');
}
const kind=f=>{const k=look(f);return['folder','image','video','audio'].includes(k)?k:['zip','other'].includes(k)?'other':'doc'};
const thumb=(f,px)=>f.thumbnailLink?.replace(/=s\d+$/,'=s'+px);
// Carpeta del grupo de WhatsApp, aunque el nombre esté escrito de otra forma
const WHATS=/wh?ats+[\s_-]?ap+|(wh?|gu)as+ap+/;let chat_=null;
const WHATSPATH='<path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>';
const whatsIcon=()=>{const s=document.createElementNS('http://www.w3.org/2000/svg','svg');s.setAttribute('viewBox','0 0 24 24');s.setAttribute('aria-hidden','true');s.innerHTML=WHATSPATH;return s};
/* Dibujos de las carpetas principales, según lo que dice su nombre: [palabras, color, dibujo]. Las que no coinciden llevan la carpeta normal */
const ART=[
  [WHATS,'#1fa855',WHATSPATH],
  [/\b(pinturas?|pintor(es)?)\b/,'#c2578a','<path d="M2 2h15.500v7H2z"/><path d="M17.500 5.500H21V12h-9.500v3" fill="none" stroke="#fff" stroke-width="2"/><path d="M9.500 14.500h4V23h-4z"/>'],
  [/\b(puertas?|cerrajeria|cerraduras?|llaves?)\b/,'#a07a45','<path fill-rule="evenodd" d="M5 1.500h14V22H5zM15 10.500a1.500 1.500 0 1 0 0 3 1.500 1.500 0 0 0 0-3z"/>'],
  [/\b(limpieza)\b/,'#3a9fb0','<path d="M10.800 1h2.400v10h-2.400zM7 11h10l3 11H4z"/>'],
  [/\b(antenas?|telecomunicaciones|internet|fibra|television)\b/,'#5b78b8','<path d="M4 10a11 11 0 0 1 16 0M7.500 14a6 6 0 0 1 9 0" fill="none" stroke="#fff" stroke-width="2.400" stroke-linecap="round"/><circle cx="12" cy="18.500" r="2.200"/>'],
  [/\b(agua|aguas|fontaneria|saneamiento|desagues?)\b/,'#2f86d6','<path d="M12 1.500C8 7.500 4.500 11 4.500 15a7.500 7.500 0 0 0 15 0c0-4-3.500-7.500-7.500-13.500z"/><path d="M8 15a4 4 0 0 0 4 4" fill="none" stroke="#2f86d6" stroke-width="1.800" stroke-linecap="round"/>'],
  [/\b(electricidad|electric[oa]s?|luz|alumbrado|fotovoltaica)\b/,'#d99a16','<path d="M14 1 4 13.500h6.500L9 23l11-13.500h-6.500z"/>'],
  [/\b(gas|caldera|calefaccion|incendios?)\b/,'#dd5f3b','<path d="M12.500 1c.500 5 6.500 7.500 6.500 13.500a7 7 0 0 1-14 0c0-3 1.500-5 3-7 .300 2 1 3 2 3.500 1-3 2-6 2.500-10z"/><path d="M12 13c1.500 2 2.500 3 2.500 4.500a2.500 2.500 0 0 1-5 0c0-1.500 1-2.500 2.500-4.500z" fill="#dd5f3b"/>'],
  [/\b(garajes?|parking|aparcamientos?|coches?)\b/,'#6a7fd0','<path fill-rule="evenodd" d="M5.500 5h13l2.500 6.500 1.500 1.500v6h-3v2.500h-3V19h-9v2.500h-3V19h-3v-6L3 11.500zM7 7l-1.500 4.500h13L17 7zM5.500 13.500a1.500 1.500 0 1 0 0 3 1.500 1.500 0 0 0 0-3zm13 0a1.500 1.500 0 1 0 0 3 1.500 1.500 0 0 0 0-3z"/>'],
  [/\b(albanileria|obras?|ladrillos?|reformas?)\b/,'#c0653f','<path d="M1.500 4h9v4.500h-9zM12 4h10.500v4.500H12zM1.500 10H6v4.500H1.500zM7.500 10h9v4.500h-9zM18 10h4.500v4.500H18zM1.500 16h9v4.500h-9zM12 16h10.500v4.500H12z"/>'],
  [/\b(planos?|proyectos?)\b/,'#2b6cb0','<path d="M2 3h20v18H2z" fill="none" stroke="#fff" stroke-width="1.800"/><path d="M2 12h6m3 0h3V3m0 9v3m0 3v3m0-9h8" fill="none" stroke="#fff" stroke-width="1.800"/>'],
  [/\b(ascensor(es)?|elevador(es)?)\b/,'#7b6fb5','<path fill-rule="evenodd" d="M3 2h18v20H3zm5.500 4L5 11h7zM15.500 18l3.500-5h-7z"/>'],
  [/\b(interior(es)?|escaleras?|portal(es)?)\b/,'#8a6fc0','<path d="M1.500 22v-5.500H7V12h5V7.500h5V3h5.500v19z"/>'],
  [/\b(tejados?|cubiertas?)\b/,'#b5523f','<path d="M12 3 1 12.500h3V21h16v-8.500h3z"/>'],
  [/\b(exterior(es)?|fachadas?|estructuras?|edificio)\b/,'#3f8f86','<path fill-rule="evenodd" d="M4 1.500h16V22h-6v-5h-4v5H4zM7 4.500v3h3v-3zm7 0v3h3v-3zM7 10v3h3v-3zm7 0v3h3v-3z"/>'],
  [/\b(jardin(es)?|zonas? verdes?)\b/,'#4c9a4c','<path d="M21 2C9 2 3 7 3 14c0 2 .500 3.500 1.500 5L3 22h2.500l1-1.500C16 22 21 14 21 2z"/>'],
  [/\b(seguros?|seguridad|polizas?)\b/,'#4a7fa5','<path d="M12 1 3 4.500V11c0 6 4 10 9 12 5-2 9-6 9-12V4.500z"/>'],
  [/\b(cuentas?|bancos?|facturas?|presupuestos?|contabilidad)\b/,'#3d9465','<path d="M19 6a7.500 7.500 0 1 0 0 12M2.500 10h11m-11 4h10" fill="none" stroke="#fff" stroke-width="2.800" stroke-linecap="round"/>'],
  [/\b(actas?|asambleas?|juntas?|vecinos|comunidad)\b/,'#a8638f','<circle cx="8" cy="7.500" r="4"/><path d="M1 21c0-5 3-8 7-8s7 3 7 8z"/><circle cx="17" cy="8.500" r="3"/><path d="M16.500 13c3.500 0 6 2.500 6 8h-5.500c0-3-.800-5.500-2.500-7.500z"/>'],
  [/\b(varios|varias|otros|otras|general)\b/,'#72808a','<circle cx="6.500" cy="6.500" r="4.500"/><path d="M13.500 2.500h8v8h-8zM6.500 13l5 9h-10zM16 13h3v3h3v3h-3v3h-3v-3h-3v-3h3z"/>'],
];
const artOf=f=>isDir(f)&&root&&f.trail?.length==1&&f.trail[0].id==root.id?ART.find(a=>a[0].test(fold(f.name).replace(/_/g,' '))):null;
function artIcon([,c,d]){
  const s=document.createElementNS('http://www.w3.org/2000/svg','svg');s.setAttribute('viewBox','0 0 64 54');s.setAttribute('class','art');s.setAttribute('aria-hidden','true');
  s.innerHTML=`<path d="M3 8a5 5 0 0 1 5-5h14.500a5 5 0 0 1 3.800 1.800L30 9h26a5 5 0 0 1 5 5v32a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5z" fill="${c}"/><path d="M3 15h58" stroke="#fff" stroke-opacity=".25" stroke-width="1.500"/><g transform="translate(18 18.500) scale(1.170)" fill="#fff">${d}</g>`;return s;
}
function picture(f,px=0){
  const k=look(f),art=artOf(f),box=el('span',{className:'i'+(art?' arty':'')},art?artIcon(art):ic(LOOK[k][0]));box.style.setProperty('--k',k=='folder'&&f.folderColorRgb||LOOK[k][1]);
  if(art)box.style.setProperty('--k',art[1]);
  if(!px||!f.thumbnailLink)return box;
  const img=el('img',{className:'i',alt:'',loading:'lazy',referrerPolicy:'no-referrer',draggable:false});img.onerror=()=>img.replaceWith(box);img.src=thumb(f,px);return img;
}
/* Editor de Google que abre cada archivo: los propios de Google y los de Office tal cual; el resto, convirtiendo una copia */
const EDITOR={doc:['document','Documentos de Google'],sheet:['spreadsheets','Hojas de cálculo de Google'],slides:['presentation','Presentaciones de Google']};
const DIRECT=/^(docx?|docm|dotx?|xlsx?|xlsm|xltx?|pptx?|pptm|ppsx?|potx?)$/;
function webEditor(f){
  const k=look(f),e=EDITOR[k],m=mimeOf(f);if(!e)return k=='text'&&extOf(f.name)!='md'?{name:EDITOR.doc[1],convert:GA+'document'}:null;
  const id=f.mimeType==LINK?f.shortcutDetails.targetId:f.id;
  if(m.startsWith(GA)||DIRECT.test(extOf(f.name))||/msword|ms-excel|ms-powerpoint|officedocument/.test(m)&&!/csv/.test(extOf(f.name)))return{name:e[1],url:`https://docs.google.com/${e[0]}/d/${id}/edit`};
  return{name:e[1],convert:GA+{doc:'document',sheet:'spreadsheet',slides:'presentation'}[k]};
}
async function openWeb(f){
  const w=webEditor(f);if(!w)throw Error('Google no tiene un editor para este tipo de archivo');
  if(w.url){window.open(withAcct(w.url),'_blank','noopener');return}
  if(!await ask('Abrir con '+w.name,`Google no puede editar «${f.name}» directamente. Se creará al lado una copia convertida; el original no cambia.`,[['Crear la copia y abrirla',true]]))return;
  const c=await(await send(`${API}/${target(f).id}/copy?supportsAllDrives=true&fields=id,webViewLink`,'POST',{name:f.name.replace(/\.[^.]+$/,''),mimeType:w.convert})).json();
  tree=null;await reload();
  dialog('Copia creada',[el('a',{className:'b pri',href:withAcct(c.webViewLink),target:'_blank',rel:'noopener',textContent:'Abrir con '+w.name,onclick:()=>$('dlg').close()})]);
}

/* ---------- Avisos ---------- */
function say(t){$('msg').className='';$('msg').textContent=t||'';$('msg').hidden=!t}
function blank(icon,text,...more){$('msg').className='void';$('msg').replaceChildren(el('div',{},ic(icon),el('p',{textContent:text}),...more));$('msg').hidden=false}
function loading(text){say(text||'');$('cols').hidden=true;$('extra').replaceChildren();$('list').className='';$('list').replaceChildren(...Array.from({length:8},()=>el('li',{className:'head ghost'})))}
let toastTimer;
function toast(text,undo){
  $('toastt').textContent=text;$('toast').hidden=false;$('undo').hidden=!undo;if(undo)lastUndo=undo;
  $('undo').onclick=guard(undoLast);
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>{$('toast').hidden=true},undo?20000:9000);
}
async function undoLast(){const u=lastUndo;if(!u)throw Error('no hay nada que deshacer');if(busy)throw Error('espera a que termine la tarea en curso');lastUndo=null;$('toast').hidden=true;await u()}

/* ---------- Sesión y llamadas a Google ---------- */
const DRIVE_='https://www.googleapis.com/auth/drive',MAIL_='https://www.googleapis.com/auth/gmail.modify',FULL_='https://mail.google.com/',GM='https://gmail.googleapis.com/gmail/v1/users/me/';
let mailOn=false,wipeOn=false,mailChecked=false;
const valid=()=>!!token&&Date.now()<expires;
function dropToken(){token='';sessionStorage.removeItem('tk');$('login').hidden=false}
function session(){
  if(valid())return Promise.resolve();
  dropToken();
  if(!waiting){
    let ok,ko;const p=new Promise((a,b)=>{ok=a;ko=b});waiting={p,ok,ko};
    if($('dlg').open)$('dlg').close();
    $('auth').hidden=false;
  }
  return waiting.p;
}
function reset(){mailReset();tally=new Map();tallyOf=null;idx=null;clearTimeout(idxSave);found.clear();veil=new Set();veilAt=0;veilJob=null;outside=[];asides=[];wide_=wideNext=false;base=null;links=[];dirs_=[];stack=[];tree=null;root=null;me=null;hist=[];pos=-1;clip=null;lastUndo=null;track();clearSel();side()}
// El permiso del correo se pide aparte, la primera vez que se entra en él: sin él, los archivos funcionan igual.
// El de borrar para siempre (wipe_), solo al vaciar la papelera del correo: Gmail no lo incluye en el normal
function login(other,post_,wipe_){
  if(!window.google?.accounts){loadGoogle();throw Error('todavía no hay conexión con Google; prueba otra vez en unos segundos')}
  if(other&&busy)throw Error('espera a que termine la tarea en curso');
  google.accounts.oauth2.initTokenClient({client_id:cfg.client,scope:DRIVE_+(post_||cfg.mail?' '+MAIL_:'')+(wipe_?' '+FULL_:''),prompt:other?'select_account':'',login_hint:other?undefined:cfg.email,
    error_callback:e=>toast(e.type=='popup_failed_to_open'?'El navegador ha bloqueado la ventana de Google. Permite las ventanas emergentes para esta página.':'No se ha completado el acceso a Google.'),
    callback:guard(async r=>{
      if(!r.access_token)throw Error(r.error||'acceso no concedido');
      token=r.access_token;expires=Date.now()+(+r.expires_in-60)*1000;wipeOn=(r.scope||'').split(' ').includes(FULL_);mailOn=wipeOn||(r.scope||'').includes(MAIL_);mailChecked=false;if(mailOn&&!cfg.mail){cfg.mail=true;saveCfg()}
      sessionStorage.tk=JSON.stringify({token,expires,client:cfg.client,mail:mailOn,wipe:wipeOn});
      $('auth').hidden=true;$('login').hidden=true;
      if(waiting){waiting.ok();waiting=null}
      if(other)reset();
      if(!root)await start();
      if(post_){if(!mailOn)throw Error('Google no ha dado el permiso del correo. Vuelve a probar y marca todas las casillas');if(wipe_&&!wipeOn){mgoal=null;throw Error('Google no ha dado el permiso para vaciar la papelera. No se ha borrado nada')}const g=mgoal||mail;mgoal=null;return g()}
    })}).requestAccessToken();
}
/* Arranque rápido: si este aparato ya tiene el índice de la cuenta, EDIFICIO se pinta con él al momento y lo demás se comprueba por detrás */
async function quick(){
  if(cfg.root||!cfg.email||!cfg.homeId||!cfg.driveId)return false;if(!idx)await idxLoad();
  const h=idx?.map.get(cfg.homeId);if(!h||idx.who!=cfg.email||!idx.token||h.parents?.[0]!=cfg.driveId)return false;
  veil=new Set((idx.veil||'').split(',').filter(Boolean));base={id:cfg.driveId,name:'Mi unidad'};root={id:h.id,name:h.name};stack=[root];links=[];dirs_=[];tree=Promise.resolve(lay());return true;
}
async function start(){
  const fast=await quick().catch(()=>{base=root=tree=null;return false});
  if(fast){side();await show()}else loading();
  try{
    const[d,a]=await Promise.all([api(`${API}/${cfg.root||'root'}?fields=id,name,mimeType&supportsAllDrives=true`).then(r=>r.json()),about(),cfg.email?idxLoad():0,setVeil()]);
    if(d.mimeType!=FOLDER)throw Error('no se ha podido abrir Mi unidad');
    await setVeil();if(veiled(d))throw Error('esa carpeta no está disponible en la app');
    if(fast){
      const again=()=>{delete cfg.driveId;cfg.email=a.user?.emailAddress;saveCfg();reset();return start()};
      if(a.user?.emailAddress!=cfg.email||d.id!=cfg.driveId)return again();
      me=a;side();if(!veilFix()){idx=null;tree=null;await everything()}else{await sync();renew()}
      if(!idx?.map.has(cfg.homeId))return again();after();return;
    }
    me=a;cfg.email=a.user?.emailAddress;saveCfg();root={id:d.id,name:cfg.root?d.name:'Mi unidad'};stack=[root];
    base=null;links=[];dirs_=[];dirAt=0;
    if(!cfg.root){
      const l=await query(`'${d.id}' in parents and mimeType='${FOLDER}' and trashed=false`),h=l.find(f=>f.id==cfg.homeId)||l.find(f=>fold(f.name).trim()==HOME);
      if(h){base={id:d.id,name:'Mi unidad'};root={id:h.id,name:h.name};stack=[root];links=l.filter(f=>f!=h);cfg.homeId=h.id;cfg.driveId=d.id;saveCfg()}
    }
  }catch(e){if(fast)throw e;$('list').replaceChildren();say('No se ha podido abrir. Pulsa Conectar para volver a intentarlo.');$('login').hidden=false;throw e}
  if(!base&&!cfg.root)dialog('Esta no es la cuenta de la comunidad',[para('Has entrado con '+(cfg.email||'otra cuenta')+', donde no está la carpeta EDIFICIO. Pulsa «Cambiar de cuenta» y elige la de la comunidad.'),btn('Cambiar de cuenta',()=>login(true))],'Seguir con esta');
  side();await show();after();
}
function after(){
  mailCount();setTimeout(bkAuto,2e4);if(base||cfg.root)everything().then(l=>{if(!dirs_.length)dirs_=l.filter(isDir);spots();
    // Se adelanta la lectura del grupo de WhatsApp (solo en memoria) para que la primera búsqueda no espere
    setTimeout(()=>chatFiles(l).filter(canChat).forEach(f=>chatLoad(f).catch(()=>{})),1500)}).catch(()=>{});
}
const about=async()=>(await api(V3+'about?fields=user(displayName,emailAddress,photoLink),storageQuota(limit,usage,usageInDriveTrash)')).json();
async function api(url,opt={},tries=0){
  await session();
  const again=async()=>{await sleep(2**tries*500+Math.random()*300);return api(url,opt,tries+1)},read=!opt.method,used=token;
  let r;
  try{r=await fetch(url,{...opt,headers:{...opt.headers,Authorization:'Bearer '+used}})}
  catch(e){if(e.name=='AbortError')throw e;if(read&&tries<3&&navigator.onLine)return again();throw Object.assign(Error(navigator.onLine?'Google no responde':'no hay conexión a internet'),{lost:true})}
  if(r.status==401&&tries<3){if(token==used)dropToken();return api(url,opt,tries+1)}
  if(!r.ok){
    const err=(await r.json().catch(()=>({}))).error||{};
    if(tries<5&&(r.status==429||/rateLimit/i.test(err.errors?.[0]?.reason||'')||(read&&r.status>=500)))return again();
    throw Error(err.message||'error '+r.status);
  }
  if(!read&&!url.includes('gmail.googleapis.com'))idxTouch();
  return r;
}
const send=(url,method,body)=>api(url,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
const patch=async(id,params,body)=>{const r=await send(`${API}/${id}?`+new URLSearchParams({supportsAllDrives:true,...params,fields:'trashed,'+FIELDS}),'PATCH',body);
  // El índice se corrige con la respuesta, sin esperar a que Google avise del cambio
  try{const f=await r.clone().json();if(idx&&f.id&&f.parents)idxPut(idx,f)}catch(e){}return r};
const mkdir=async(name,parent)=>(await send(API+'?supportsAllDrives=true&fields=id,name,mimeType','POST',{name,mimeType:FOLDER,parents:[parent]})).json();

/* Carpetas vetadas: las que se llaman «backup…» no existen para la app, ni lo que hay dentro. Todas las listas de Drive pasan por query, y ahí se quitan */
const SECRET=/^back[\s_-]*up/,isSecret=n=>SECRET.test(fold(n||'').trim());let veil=new Set(),veilAt=0,veilJob=null;
const veiled=f=>veil.has(f.id)||veil.has(f.shortcutDetails?.targetId)||(f.parents||[]).some(p=>veil.has(p))||isDir(f)&&isSecret(f.name);
function setVeil(){
  if(veilJob)return veilJob;if(Date.now()-veilAt<6e4)return;
  const job=veilJob=(async()=>{
    const l=await rawQuery(`mimeType='${FOLDER}'`,{fields:'nextPageToken,files(id,name,parents)'}),kids=new Map(),ids=new Set,go=l.filter(f=>isSecret(f.name)).map(f=>f.id);
    l.forEach(f=>(f.parents||[]).forEach(p=>kids.set(p,[...(kids.get(p)||[]),f.id])));
    while(go.length){const i=go.pop();if(ids.has(i))continue;ids.add(i);go.push(...(kids.get(i)||[]))}
    if(veilJob==job){veil=ids;veilAt=Date.now()}
  })().finally(()=>{if(veilJob==job)veilJob=null});
  return job;
}
async function query(q,opt){const[l]=await Promise.all([rawQuery(q,opt),setVeil()]);return l.filter(f=>!veiled(f))}
async function rawQuery(q,{max=Infinity,tick,...more}={}){
  const out=[];let page='';
  do{
    const p=new URLSearchParams({q,fields:`nextPageToken,files(${FIELDS})`,pageSize:Math.min(1000,max),supportsAllDrives:true,includeItemsFromAllDrives:true,...more});
    if(page)p.set('pageToken',page);
    const d=await(await api(API+'?'+p)).json();out.push(...d.files);page=d.nextPageToken||'';tick?.(out.length);
  }while(page&&out.length<max);
  return out;
}
const children=async(id,trail)=>{const l=await query(`'${id}' in parents and trashed=false`);if(idx&&!cfg.root)learn(id,l);l.forEach(f=>{f.trail=trail});return l};
/* Recorre una carpeta entera. «trail» es el camino desde la raíz, incluida la propia carpeta. */
async function walk(trail){
  const n=seq,out=[],queue=[trail],seen=new Set();
  while(queue.length){
    if(n==seq)say('Leyendo subcarpetas… '+count(out.length,'elemento','elementos'));
    const lots=await Promise.all(queue.splice(0,8).map(t=>children(t[t.length-1].id,t)));
    for(const f of lots.flat()){
      out.push(f);
      if(isDir(f)&&!seen.has(f.id)){seen.add(f.id);queue.push([...f.trail,{id:f.id,name:f.name}])}
    }
  }
  return out;
}
/* Una búsqueda se puede ampliar a las otras carpetas de Mi unidad con un botón; la siguiente vuelve a ser solo de la carpeta de trabajo */
let outside=[],wide_=false,wideNext=false;
/* Carpetas principales que quedan fuera de las búsquedas. Cada una tiene arriba un botón que la incluye en una sola búsqueda: la que se está viendo o, si no hay ninguna, la siguiente.
   now: incluida en la búsqueda actual; next: lo estará en la siguiente; own: la propia búsqueda es de esa carpeta o de su tema, así que siempre la incluye */
// Estos botones van en el lateral
const MORE_=$('more');
const APART=['planos','varios'].map(k=>({k,now:false,next:false,own:false}));
const apartDir=a=>scoped()?dirs_.find(d=>d.trail.length==1&&fold(d.name).trim()==a.k):null;
// En la pantalla principal no salen: se abren desde «Otras carpetas», en el lateral
let asides=[];const apartName=f=>isDir(f)&&APART.some(a=>a.k==fold(f.name).trim()),sameDirs=l=>l.map(f=>f.id+f.name).join();
const inApart=(a,f)=>{const p=apartDir(a);return!!p&&(f.id==p.id||f.trail.some(t=>t.id==p.id))};
// Una carpeta cuenta como vacía si no hay ningún archivo dentro, tampoco en sus subcarpetas
const filled=l=>{const ok=new Set;l.forEach(f=>{if(!isDir(f))f.trail.forEach(t=>ok.add(t.id))});return l.filter(f=>!isDir(f)||ok.has(f.id))};
const pool=async(own=()=>false,empties=false)=>{
  wide_=wideNext;wideNext=false;APART.forEach(a=>{a.own=!!own(a);a.now=a.next||a.own;a.next=false});spots();const l=await everything(),out=new Set(APART.filter(a=>!a.now).map(a=>apartDir(a)?.id).filter(Boolean));
  const in_=(empties?l:filled(l)).filter(f=>!out.has(f.id)&&!f.trail.some(t=>out.has(t.id)));return wide_?[...in_,...(empties?outside:filled(outside))]:in_};
const keepScope=()=>{wideNext=wideNext||wide_;APART.forEach(a=>{a.next=a.next||a.now&&!a.own})};
const searching=()=>mode!='folder'&&!!lastPaint?.[1].search;
function toggleApart(a){
  if(a.own&&searching())return toast('Esta búsqueda es de la carpeta '+a.k.toUpperCase()+', así que siempre la incluye.');
  if(searching()){hush();keepScope();a.next=!a.now;return quiet(current)}
  a.next=!a.next;spots();
}
function spots(){
  const h=$('home_');if(!h)return;$('d_home')?.classList.toggle('on',!!root&&mode=='folder'&&stack.length==1&&here().id==root.id);$('also').hidden=!APART.some(apartDir);h.hidden=!root;h.lastChild.replaceChildren(el('i',{textContent:'VOLVER A '}),root?.name||'');h.title='Volver a la carpeta '+(root?.name||'');h.classList.toggle('on',mode=='folder'&&stack.length==1&&here().id==root?.id);
  {const b=$('in_wide'),on=wide_||wideNext,n=wideName();b.hidden=!root||!links.length;b.classList.toggle('on',on);b.setAttribute('aria-pressed',on);b.ariaLabel='Buscar también en carpeta '+n;
    b.replaceChildren(ic(on?'check':'search'),el('span',{textContent:'Buscar también en carpeta '+n}));b.title=(on?'Pulsa para dejar fuera la carpeta ':'Incluye en una sola búsqueda la carpeta ')+n}
  for(const a of APART){
    const b=$('in_'+a.k),on=a.now||a.next,n=a.k.toUpperCase();b.hidden=!apartDir(a);b.classList.toggle('on',on);b.setAttribute('aria-pressed',on);b.ariaLabel='Buscar también en carpeta '+n;
    b.replaceChildren(ic(on?'check':'search'),el('span',{textContent:'Buscar también en carpeta '+n}));b.title=(on?'Pulsa para dejar fuera la carpeta ':'Incluye en una sola búsqueda la carpeta ')+n;
  }
}
// Las carpetas de fuera de EDIFICIO (AÑOS_2022_2023) tienen el mismo botón que PLANOS y VARIOS: vale para una búsqueda
const wideName=()=>links.map(f=>f.name).join(' y ');
function toggleWide(){if(searching())return widen(!wide_);wideNext=!wideNext;spots()}
const widen=on=>{hush();keepScope();wideNext=on;return quiet(current)};
const wideBtn=()=>{const t=wideName();return el('button',{className:'wide'+(wide_?' pri':''),title:wide_?'Volver a buscar solo en '+root.name:'',textContent:wide_?'✓ Incluye '+t+' · Quitar':'Buscar también en '+t,onclick:guard(()=>widen(!wide_))})};
/* Pone a cada elemento su camino desde la raíz y deja fuera lo que no cuelga de ella */
function graft(all,from=[[root.id,[root]]]){
  const dirs=new Map(all.filter(isDir).map(f=>[f.id,f])),memo=new Map(from);
  const trail=id=>{
    if(memo.has(id))return memo.get(id);memo.set(id,null);
    const d=dirs.get(id),t=d&&trail(d.parents?.[0]),r=t?[...t,{id,name:d.name}]:null;memo.set(id,r);return r;
  };
  return all.filter(f=>{const t=trail(f.parents?.[0]);if(t)f.trail=t;return t});
}
const dirSig=l=>l.map(f=>f.id+f.name+f.trail.map(t=>t.id)).sort().join('|');
function setDirs(all){
  dirs_=graft(all.filter(isDir)).sort((a,b)=>ESN.compare(a.name,b.name));dirAt=Date.now();spots();
  if(base){const s=links.map(f=>f.id+f.name).join();links=all.filter(f=>isDir(f)&&f.parents?.[0]==base.id&&f.id!=root.id).sort((a,b)=>ESN.compare(a.name,b.name));if(links.map(f=>f.id+f.name).join()!=s){side();spots()}}
}
/* Mira si hay carpetas nuevas, cambiadas o borradas en Drive; devuelve si algo cambió */
async function freshDirs(wait=15e3){
  if(!root||!valid()||!navigator.onLine||Date.now()-dirAt<wait)return false;
  const r=root,old=dirSig(dirs_);dirAt=Date.now();if(canSync()){await sync();return r==root&&dirSig(dirs_)!=old}
  const l=await query(`mimeType='${FOLDER}' and trashed=false`);if(r!=root)return false;
  setDirs(l);if(dirSig(dirs_)==old)return false;tree=null;return true;
}
/* ---------- Índice en segundo plano ---------- */
/* La lista de todo el Drive (nombres, carpetas, fechas…, no el contenido) se guarda en este dispositivo. Al arrancar se carga de ahí y a Google solo se le
   pregunta qué ha cambiado desde la última vez, así que tarda lo mismo con cien archivos que con miles. Lo vetado no entra nunca en ella */
const IDXV='1'+FIELDS,IDXOLD=3*36e5;let idx=null,idxAt=0,idxRun=Promise.resolve(),idxSave=0,idxLate=0,idxFresh=null;
const veilSig=()=>[...veil].sort().join();
function idxStore(access,fn){
  return new Promise((ok,ko)=>{
    const o=indexedDB.open('indice',1);o.onupgradeneeded=()=>o.result.createObjectStore('i',{keyPath:'who'});o.onerror=()=>ko(o.error);
    o.onsuccess=()=>{const db=o.result,t=db.transaction('i',access),r=fn(t.objectStore('i'));t.oncomplete=()=>{db.close();ok(r?.result)};t.onerror=t.onabort=()=>{db.close();ko(t.error)}};
  });
}
async function idxLoad(){
  const who=cfg.email,x=await idxStore('readonly',s=>s.get(who)).catch(()=>null);
  if(x&&x.v==IDXV&&who==cfg.email&&!idx)idx={who,token:x.token,at:x.at,veil:x.veil,map:new Map(x.files.map(f=>[f.id,f]))};
}
function idxKeep(){
  clearTimeout(idxSave);idxSave=setTimeout(()=>{const i=idx;if(!i)return;
    const files=[...i.map.values()].filter(f=>!veiled(f)).map(({trail,loose,mark,...f})=>f);
    idxStore('readwrite',s=>{s.clear();return s.put({who:i.who,v:IDXV,token:i.token,at:i.at,veil:i.veil,files})}).catch(()=>{})},2500);
}
const idxPut=(i,f)=>{if(f.trashed||veiled(f))return i.map.delete(f.id);const{trashed,...x}=f;i.map.set(x.id,x);return true};
// Las lecturas van de una en una para que no se pisen
const inTurn=fn=>{const p=idxRun.then(fn);idxRun=p.catch(()=>{});return p};
/* Pide a Google solo lo que ha cambiado; devuelve si había algo */
const idxPull=()=>inTurn(async()=>{
  const i=idx;if(!i)return false;let any=false,t=i.token;
  do{
    const d=await(await api(V3+'changes?'+new URLSearchParams({pageToken:t,pageSize:1000,supportsAllDrives:true,includeItemsFromAllDrives:true,fields:`nextPageToken,newStartPageToken,changes(changeType,fileId,removed,file(trashed,${FIELDS}))`}))).json();
    for(const c of d.changes||[]){if(!c.fileId)continue;if(c.removed||!c.file)any=i.map.delete(c.fileId)||any;else any=idxPut(i,c.file)||any}
    t=d.nextPageToken;i.token=t||d.newStartPageToken||i.token;
  }while(t);
  idxAt=Date.now();if(any&&i==idx)idxKeep();return any;
});
/* Lista completa: solo la primera vez y, de tarde en tarde, por detrás, para renovar las miniaturas (caducan) */
const idxFull=tick=>inTurn(async()=>{
  const who=cfg.email,at=Date.now(),{startPageToken:token}=await api(V3+'changes/startPageToken?supportsAllDrives=true').then(r=>r.json()).catch(()=>({})),all=await query('trashed=false',{tick});
  // Sin testigo de cambios no hay índice que mantener: se releerá todo, como antes
  if(who!=cfg.email||!root)return;idx={who,token,at,veil:veilSig(),map:new Map(all.map(f=>[f.id,f]))};idxAt=at;idxKeep();
});
/* Lo que Google acaba de contestar de una carpeta corrige el índice. Lo recién creado no se quita, por si la lista de Google va con retraso */
function learn(id,l){
  const i=idx,got=new Set(l.map(f=>f.id)),new_=new Date(Date.now()-12e4).toISOString();let any=false;
  for(const f of i.map.values())if(f.parents?.[0]==id&&!got.has(f.id)&&!(f.createdTime>new_)){i.map.delete(f.id);any=true}
  for(const f of l){const o=i.map.get(f.id);if(!o||o.parents?.[0]!=id||faceOf(o)!=faceOf(f))any=true;i.map.set(f.id,f)}
  if(any){idxKeep();if(tree&&root){tree=Promise.resolve(lay());tallies()}}
}
const faceOf=(f,pic)=>[f.id,f.name,f.modifiedTime,f.size,f.starred,f.folderColorRgb,f.description,f.shared,pic?f.thumbnailLink:!!f.thumbnailLink].join('|');
/* Carpetas vetadas nuevas: se quitan del índice sin rehacerlo. Si alguna ha dejado de estarlo, devuelve false y hay que leerlo todo */
function veilFix(){
  if(!idx)return true;const now=veilSig();if(idx.veil==now)return true;
  if((idx.veil||'').split(',').some(v=>v&&!veil.has(v)))return false;
  for(const f of[...idx.map.values()])if(veiled(f))idx.map.delete(f.id);idx.veil=now;idxKeep();return true;
}
const renew=()=>{const r=root;if(idx&&Date.now()-idx.at>IDXOLD&&!idxFresh)idxFresh=setTimeout(()=>idxFull().then(()=>{if(r==root&&idx&&tree){tree=Promise.resolve(lay());tallies()}}).catch(()=>{}).finally(()=>{idxFresh=null}),6000)};
const lay=()=>{const all=[...idx.map.values()].filter(f=>!veiled(f));setDirs(all);outside=links.length?graft(all,links.map(l=>[l.id,[OUT,{id:l.id,name:l.name}]])):[];return graft(all)};
const canSync=()=>idx&&tree&&!cfg.root&&root&&valid()&&navigator.onLine;
/* Pone el índice al día sin que nadie espere */
async function sync(){
  if(!canSync()||!idx.token)return false;const r=root,any=await idxPull();if(any&&r==root&&idx&&tree){tree=Promise.resolve(lay());tallies()}return any;
}
const hum=()=>sync().catch(()=>{});
// Tras un cambio hecho aquí, Google puede tardar unos segundos en contarlo: se vuelve a mirar
const idxTouch=()=>{found.clear();clearTimeout(idxLate);idxLate=setTimeout(hum,5000)};
setInterval(()=>{if(!document.hidden)hum()},12e4);
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&Date.now()-idxAt>3e4)hum()});
/* Todo el Drive de una vez: mucho más rápido que ir carpeta por carpeta */
async function flat(){
  const n=seq,r=root,tick=c=>{if(n==seq&&mode!='folder')say('Leyendo tus documentos… '+count(c,'elemento','elementos'))};
  await Promise.all([setVeil(),idx?0:idxLoad()]);
  if(idx&&(idx.who!=cfg.email||!veilFix()))idx=null;
  if(idx&&!idx.token)idx=null;
  if(idx)try{await idxPull()}catch(e){idx=null}
  if(!idx)await idxFull(tick);
  else renew();
  if(!idx||r!=root)throw Error('se ha cambiado de cuenta');
  return lay();
}
/* Lo que Google encuentra dentro de los documentos: solo hacen falta los identificadores. Se recuerda unos minutos */
const found=new Map();
function findIds(q,max=2000){
  const c=found.get(q);if(c&&Date.now()-c.t<3e5)return c.p;
  const p=query(q,{max,fields:'nextPageToken,files(id,name,mimeType,parents,shortcutDetails)'}).then(l=>new Set(l.map(f=>f.id)));found.set(q,{t:Date.now(),p});p.catch(()=>found.delete(q));return p;
}
function everything(){
  if(!tree){const p=cfg.root?walk([root]):flat();tree=p;p.catch(()=>{if(tree==p)tree=null})}
  else if(Date.now()-idxAt>3e4)hum();
  return tree;
}
async function under(trail){
  if(trail[0].id!=root.id)return walk(trail);
  if(trail.length==1)return everything();
  const id=trail[trail.length-1].id;
  return tree||idx&&!cfg.root?(await everything()).filter(f=>f.trail.some(t=>t.id==id)):walk(trail);
}
const SHARED={id:'',name:'Compartidos conmigo',view:()=>shared()};
/* Los resultados que da Google no traen el camino: se busca subiendo de carpeta en carpeta */
async function locate(f){
  if(!f.loose)return f.trail;
  const t=[];let p=f.parents?.[0];
  while(p&&p!=root.id&&t.length<100){
    let d;try{d=await(await api(`${API}/${p}?fields=id,name,parents&supportsAllDrives=true`)).json()}catch(e){break}
    t.unshift({id:d.id,name:d.name});p=d.parents?.[0];
  }
  const out=base&&t[0]?.id==base.id;if(out)t.shift();f.trail=[p==root.id?root:out?OUT:SHARED,...t];f.loose=false;return f.trail;
}
const loose=l=>{l.forEach(f=>{f.trail=[root];f.loose=true});return l};

/* ---------- Navegación ---------- */
let deeper=false; // Entrar en una carpeta de Archivados: Atrás debe volver a la lista de carpetas
function begin(m,again){
  dict_?.stop();wide_=false;APART.forEach(a=>{a.now=a.own=false});  if(!replay)hush();money_=null;chat_=null;mode=m;current=again;moneyQ=[];$('year').hidden=true;focusOn=null;anchor=-1;closePop();
  if(!replay){hist.length=['search','saved','mail'].includes(m)&&hist[pos]?.m==m&&!deeper?pos:pos+1;hist.push({m,again});pos=hist.length-1;track()}
  deeper=false;clearSel();$('extra').replaceChildren();buttons();return ++seq;
}
const quiet=fn=>{replay=true;try{return fn()}finally{replay=false}};
// En Android, Atrás vuelve a la pantalla anterior. No se usa el historial del navegador: con él, window.close() dejaría de funcionar y no se podría salir
const track=()=>{if(!PC)watch_('nav',pos>0&&(()=>guard(()=>step(-1))()))};
function step(d){const e=hist[pos+d];if(!e)return;pos+=d;track();return quiet(e.again)}
const reload=async()=>{tree=null;keepScope();if(current)await quiet(current)};
const MAILS=['mail','read','write'];
function buttons(){
  document.body.classList.toggle('mailing',MAILS.includes(mode));$('d_mail')?.classList.toggle('on',MAILS.includes(mode));document.querySelector('#menubar [data-menu="Archivo"]')?.classList.toggle('on',!mode||mode=='folder');$('mailb')?.classList.toggle('on',MAILS.includes(mode)&&!(mode!='write'&&mbox=='VIP'&&!mq));
  $('back').disabled=pos<1;$('fwd').disabled=pos>=hist.length-1;$('up').disabled=!root||mode=='folder'&&stack.length<2;
  $('view').replaceChildren(ic(cfg.grid?'list':'grid'));$('det').classList.toggle('on',!!cfg.info);
  document.querySelectorAll('#side>.go').forEach(b=>b.classList.toggle('on',!!b.dataset.k&&b.dataset.k==(mode=='folder'?stack.length==1&&here().id==root?.id?'home':'pin'+here()?.id:/mail|read/.test(mode)&&mbox=='VIP'&&!mq?'vip':mode)));spots();
}
function crumbs(title){
  if(title){$('where').replaceChildren(el('strong',{textContent:title}));return}
  $('where').replaceChildren(...stack.flatMap((s,i)=>{
    if(i==stack.length-1)return[el('strong',{textContent:s.name})];
    const b=el('button',{textContent:s.name,title:s.name,onclick:guard(()=>s.view?s.view():go(stack.slice(0,i+1)))});if(s.id)dropOn(b,s);
    return[b,el('i',{textContent:'›'})];
  }));
}
const go=trail=>{stack=trail;return show()};
/* Entrar en una carpeta: si está en el índice sale al momento y se compara con Google por detrás; solo se vuelve a pintar si algo ha cambiado */
async function show(){
  const s=[...stack],id=here().id,n=begin('folder',()=>go(s)),opt={empty:'Esta carpeta está vacía. '+(PC?'Arrastra archivos aquí para subirlos.':'Pulsa «Nuevo» para subir archivos o fotos.')};$('q').value='';crumbs();
  const main=files=>{
    if(!(scoped()&&s.length==1&&s[0].id==root.id))return files;
    const out=files.filter(apartName).sort((a,b)=>a.name.localeCompare(b.name,'es'));if(sameDirs(out)!=sameDirs(asides)){asides=out;side()}return files.filter(f=>!apartName(f));
  };
  const now=tree&&idx&&!cfg.root?[...idx.map.values()].filter(f=>f.parents?.[0]==id&&!veiled(f)):[];
  if(!now.length){loading();const files=await children(id,s);if(n==seq)paint(main(files),opt);return}
  now.forEach(f=>{f.trail=s});const pic=Date.now()-idx.at>IDXOLD,sig=l=>l.map(f=>faceOf(f,pic)).sort().join('\n'),was=main(now),had=sig(was);paint(was,opt);
  children(id,s).then(l=>{
    if(n!=seq)return;const files=main(l);if(sig(files)==had)return;
    const top=$('scroll').scrollTop,on=new Set(sel.keys()),f=focusOn?.id;paint(files,opt);shown.forEach(x=>{if(on.has(x.id))pick(x,true);if(x.id==f)focusOn=x});$('scroll').scrollTop=top;
  }).catch(()=>{});
}
async function virtual(title,build,opt={}){
  online();const n=begin(opt.mode||'virtual',()=>virtual(title,build,opt));$('q').value='';crumbs(title);loading();
  const files=await build();if(n==seq)paint(files,{keep:true,...opt});
}
let typed_='';
async function search(text=$('q').value.trim()){
  if(mode=='saved')return saved();
  online();if(!text)return show();
  if(mode=='search'&&!replay&&typed_&&(text.startsWith(typed_)||typed_.startsWith(text))){APART.forEach(a=>{a.next=a.next||a.now});wideNext=wideNext||wide_}typed_=text;
  const n=begin('search',()=>{$('q').value=text;return search(text)});crumbs('Resultados de «'+text+'»');if(!tree)loading();
  const all=await pool(),words=fold(text).split(/\s+/);
  if(n==seq&&text.length>2)askChat(n,textHits(text),true);
  if(n==seq)paint(all.filter(f=>{const s=fold(f.name+' '+(f.description||''));return words.every(w=>s.includes(w))}),{search:true,empty:'Ningún nombre coincide.',buttons:[el('button',{textContent:'Buscar también dentro de los documentos',onclick:guard(()=>inside(text))})]});
}
const inside=text=>virtual('Documentos que contienen «'+text+'»',async()=>{askChat(seq,textHits(text),true);const w=fold(text).split(/\s+/),split=l=>{const by=f=>w.every(x=>fold(f.name).includes(x));return[...l.filter(by).map(f=>({...f,group:'Por el nombre'})),...l.filter(f=>!by(f)).map(f=>({...f,group:TEXTO}))]};
  const q=`fullText contains '${text.replace(/[\\']/g,'\\$&')}' and trashed=false`;
  if(scoped()){const ids=await findIds(q);return split((await pool()).filter(f=>ids.has(f.id)))}
  return split(loose(await query(q,{max:1000})));
},{search:true,empty:'Google no encuentra ese texto en ningún documento.'});
function up(){
  online();if(mode=='read'||mode=='write')return mail();if(mode!='folder')return show();
  if(stack.length<2)return;const p=stack[stack.length-2];return p.view?p.view():go(stack.slice(0,-1));
}
async function openItem(f){
  const t=target(f);
  if(!isDir(t))return view(f);
  return go([...await locate(f),{id:t.id,name:f.name}]);
}
/* Un acceso directo se abre y se descarga como el archivo al que apunta */
function target(f){
  if(f.mimeType!=LINK)return f;
  if(!f.shortcutDetails?.targetId)throw Error('este acceso directo no apunta a ningún archivo');
  if(veiled(f))throw Error('ese acceso directo no está disponible en la app');
  return{...f,id:f.shortcutDetails.targetId,mimeType:f.shortcutDetails.targetMimeType,size:undefined};
}
const recent=()=>virtual('Recientes',async()=>scoped()?(await everything()).filter(f=>!isDir(f)).sort(SORT.date).slice(0,200):loose(await query(`trashed=false and mimeType!='${FOLDER}'`,{max:200,pageSize:200,orderBy:'modifiedTime desc'})),{mode:'recent'});
const starred=()=>virtual('Destacados',async()=>scoped()?(await everything()).filter(f=>f.starred):loose(await query('starred=true and trashed=false')),{mode:'starred',keep:false,empty:'No hay nada destacado.'});
const shared=()=>virtual(SHARED.name,async()=>{const l=await query('sharedWithMe=true and trashed=false');l.forEach(f=>{f.trail=[SHARED]});return l},{mode:'shared',keep:false,empty:'Nadie ha compartido nada contigo.'});
const bin=()=>virtual('Papelera',async()=>loose((await query('trashed=true')).filter(f=>f.explicitlyTrashed!==false)),{mode:'trash',keep:false,empty:'La papelera está vacía.',note:'Google borra definitivamente lo que lleva 30 días aquí.',open:f=>{if(isDir(f))throw Error('restaura la carpeta para poder abrirla');return view(f)}});
async function restore(l){
  const r=await run('Restaurando',l,f=>patch(f.id,{},{trashed:false}));await reload();
  report(r,count(r.ok.length,'elemento restaurado','elementos restaurados'),undoWith('Devolviendo a la papelera',r.ok,f=>patch(f.id,{},{trashed:true})));
}

/* ---------- Lista ---------- */
const ESB=new Intl.Collator('es',{numeric:true,sensitivity:'base'});
const SORT={
  name:(a,b)=>ESB.compare(a.name,b.name),
  date:(a,b)=>{const x=a.modifiedTime||'',y=b.modifiedTime||'';return x<y?1:x>y?-1:0},
  size:(a,b)=>(+b.size||0)-(+a.size||0),
  type:(a,b)=>LOOK[look(a)][2].localeCompare(LOOK[look(b)][2],'es')
};
const SORTS=[['name','Nombre'],['date','Fecha'],['size','Tamaño'],['type','Tipo']];
function sortBy(k){cfg.flip=(cfg.sort||'name')==k?!cfg.flip:false;cfg.sort=k;saveCfg();repaint()}
const repaint=()=>{if(lastPaint)paint(...lastPaint);buttons()};
let lastPaint=null,watcher=null;
/* Búsquedas: siempre de más reciente a más antiguo dentro de cada bloque, con filtro por año */
const TEXTO='Por el texto que contienen',yearOf=f=>(f.modifiedTime?new Date(f.modifiedTime).getFullYear()+'':'');
function years(files,on){
  const y=$('year'),now=new Date().getFullYear()+'',was=y.value;y.hidden=!on;if(!on)return'';
  const l=[...new Set([now,was,...files.map(yearOf)])].filter(Boolean).sort().reverse();
  y.replaceChildren(new Option('Todos los años',''),...l.map(v=>new Option(v==now?`Año actual (${v})`:v,v)));y.value=was;return was;
}
function paint(files,opt={}){
  lastPaint=[files,opt];
  const type=$('type').value,year=years(files,opt.search);let l=files.filter(f=>(!type||kind(f)==type)&&(!year||yearOf(f)==year));
  if(opt.search){const g=[...new Set(l.map(f=>f.group))];l.sort((a,b)=>g.indexOf(a.group)-g.indexOf(b.group)||SORT.date(a,b)||SORT.name(a,b))}
  else if(!opt.keep){const s=SORT[cfg.sort]||SORT.name,d=cfg.flip?-1:1;l.sort((a,b)=>(isDir(b)-isDir(a))||s(a,b)*d||SORT.name(a,b))}
  shown=l;const grid=opt.grid??cfg.grid;clearSel();$('list').className=(grid?'grid':'')+(opt.search?' found':'');$('extra').className=opt.search?'found':'';$('list').replaceChildren();document.body.classList.toggle('dense',!!cfg.dense);
  $('list').style.setProperty('--tile',(opt.search?{s:96,l:190}[cfg.tile]||(innerWidth<=760?104:116):{s:120,l:250}[cfg.tile]||170)+'px');
  if(l.length)say(opt.note);else blank(files.length?'search':'folder',files.length?year?'No hay nada de '+year+(type?' de ese tipo':'')+'. Elige otro año arriba.':'No hay nada de ese tipo aquí.':opt.empty||'No hay nada aquí.');
  $('extra').replaceChildren(...(opt.buttons||[]));if(opt.search&&links.length&&!opt.nowide)$('extra').append(wideBtn());if(opt.search&&TTS&&l.length)$('extra').append(talkBtn());
  if(opt.mark?.size&&l.length)$('extra').append(el('button',{textContent:opt.markLabel,onclick:()=>{clearSel();shown.forEach(f=>{if(opt.mark.has(f.id))pick(f,true)})}}));
  $('cols').hidden=grid||!l.length;
  const col=(k,t,c)=>el('button',{className:c+((opt.search?k=='date':(cfg.sort||'name')==k&&!opt.keep)?' on':''),textContent:t+(opt.search?k=='date'?' ↓':'':(cfg.sort||'name')==k&&!opt.keep?cfg.flip?' ↑':' ↓':''),disabled:!!(opt.keep||opt.search),onclick:()=>sortBy(k)});
  $('cols').replaceChildren(el('input',{type:'checkbox',ariaLabel:'Marcar todo',id:'all',onchange:e=>pickAll(e.target.checked)}),col('name','Nombre','c1'),col('date','Modificado','date'),col('size','Tamaño','size'),el('span',{className:'last'}));
  more(0,opt);counts();if(l.some(isDir))tallies();if(opt.search){chatBox();sums();moneyWait=amounts(files).catch(()=>{})}
}
function more(from,opt){
  let group=from?shown[from-1].group:undefined;const box=document.createDocumentFragment();
  for(const f of shown.slice(from,from+PAGE)){
    if(f.group!==group){group=f.group;if(group==TEXTO)box.append(el('li',{className:'head intext'},ic('doc'),el('div',{},el('strong',{textContent:'Textos de dentro de los documentos que coinciden'}),el('p',{textContent:'El nombre de estos archivos no coincide. Las palabras de la búsqueda aparecen en el texto que hay dentro del documento o de la foto.'}),opt.words?el('p',{textContent:'Palabras buscadas: '+opt.words}):'')));else if(group)box.append(el('li',{className:'head',textContent:group}))}
    const li=line(f,opt);if(f.group==TEXTO)li.classList.add('intext');box.append(li);
  }
  $('list').append(box);watcher?.disconnect();
  const left=shown.length-from-PAGE;
  if(left>0){
    const li=el('li',{className:'head'}),next=()=>{li.remove();more(from+PAGE,opt)};
    li.append(el('button',{textContent:`Mostrar más (quedan ${left.toLocaleString('es')})`,onclick:next}));$('list').append(li);
    watcher=new IntersectionObserver(e=>{if(e.some(x=>x.isIntersecting))next()},{root:$('scroll'),rootMargin:'600px'});watcher.observe(li);
  }
}
function line(f,opt){
  const grid=opt.grid??cfg.grid,k=look(f),name=el('span',{},f.name+(f.mimeType==LINK?' ↗':''));if(f.starred)name.append(ic('star','st'));if(isDir(f)&&mode!='trash'&&mode!='saved')name.append(badge(f.id));
  const t=el('span',{className:'t'},name),bytes=f.total??f.size,day=f.modifiedTime?new Date(f.modifiedTime).toLocaleDateString('es',{day:'numeric',month:'short',year:'numeric'}):'';
  if(mode!='folder'&&pathOf(f))t.append(el('small',{textContent:pathOf(f)}));
  if(opt.search&&!isDir(f))t.append(moneyLine(f));
  t.append(el('small',{className:'meta',textContent:[bytes!=null?size(bytes):'',day].filter(Boolean).join(' · ')}));
  if(f.share!=null){const b=el('i');b.style.width=f.share*100+'%';t.append(el('span',{className:'bar'},b))}
  const b=el('button',{className:'n',title:f.name},picture(f,grid?400:['image','video'].includes(k)?80:0),t),box=el('input',{type:'checkbox',ariaLabel:'Marcar '+f.name});
  const li=el('li',{draggable:mode!='saved'&&mode!='trash'},box,b,el('span',{className:'date',textContent:day}),el('span',{className:'size',textContent:bytes!=null?size(bytes):isDir(f)?'':'—'}),
    el('button',{className:'m ib',ariaLabel:'Opciones de '+f.name,onclick:e=>{e.stopPropagation();popup(itemMenu(f,opt),e.currentTarget)}},ic('dots')));
  f.mark=on=>{box.checked=on;li.classList.toggle('on',on)};
  const range=e=>{
    const i=shown.indexOf(f);
    if(e.shiftKey&&anchor>=0){for(let j=Math.min(i,anchor);j<=Math.max(i,anchor);j++)pick(shown[j],true,true);selbar()}else pick(f,!sel.has(f.id));
    anchor=i;
  };
  box.onclick=e=>{if(e.shiftKey&&anchor>=0){setTimeout(()=>range(e))}else{anchor=shown.indexOf(f);pick(f,box.checked)}};
  b.onclick=e=>{if(e.ctrlKey||e.metaKey||e.shiftKey)range(e);else guard(opt.open||openItem)(f)};
  li.oncontextmenu=e=>{e.preventDefault();popup(itemMenu(f,opt),{x:e.clientX,y:e.clientY})};
  li.ondragstart=e=>{if(!sel.has(f.id)){clearSel();pick(f,true)}e.dataTransfer.setData('application/x-appdrive','1');e.dataTransfer.effectAllowed='move'};
  if(isDir(f)&&mode!='trash')dropOn(li,f);
  if(sel.has(f.id))f.mark(true);if(clip?.cut&&clip.l.some(x=>x.id==f.id))li.classList.add('cut');
  return li;
}
const inner=e=>e.dataTransfer?.types.includes('application/x-appdrive');
function dropOn(e,to){
  e.addEventListener('dragover',ev=>{if(inner(ev)&&!sel.has(to.id)){ev.preventDefault();ev.stopPropagation();e.classList.add('over')}});
  e.addEventListener('dragleave',()=>e.classList.remove('over'));
  e.addEventListener('drop',guard(async ev=>{e.classList.remove('over');if(!inner(ev)||sel.has(to.id))return;ev.preventDefault();ev.stopPropagation();await moveTo([...sel.values()],to.id,to.name)}));
}

/* ---------- Selección ---------- */
function pick(f,on,silent){on?sel.set(f.id,f):sel.delete(f.id);f.mark?.(on);if(!silent)selbar()}
function pickAll(on){shown.forEach(f=>pick(f,on,true));selbar()}
function clearSel(){sel.forEach(f=>f.mark?.(false));sel=new Map();selbar()}
const chosen=()=>{if(!sel.size)throw Error('marca antes algún archivo');return[...sel.values()]};
function selbar(){
  const l=[...sel.values()],b=$('selbar');b.hidden=!l.length;$('bar').hidden=!!l.length;const all=$('all');if(all)all.checked=!!l.length&&l.length==shown.length;
  counts();detail();if(!l.length)return b.replaceChildren();
  const add=(icon,text,fn)=>el('button',{title:text,onclick:guard(fn)},ic(icon),text);
  b.replaceChildren(ib('close','Quitar selección',clearSel),el('strong',{textContent:count(l.length,'marcado','marcados')}));
  if(mode=='saved')b.append(add('trash','Quitar de guardados',()=>forget(l)));
  else if(mode=='trash')b.append(add('undo','Restaurar',()=>restore(l)));
  else b.append(add('offline','Copiar al '+DEV,()=>copyOut(l)),add('check','Sin conexión',()=>keep(l)),add('move','Mover',()=>move(l)),add('edit','Renombrar',()=>rename(l)),add('trash','Papelera',()=>trash(l)));
}
function counts(){
  const l=[...sel.values()],sum=x=>x.reduce((s,f)=>s+(+f.size||0),0),d=shown.filter(isDir).length;
  $('st1').textContent=shown.length?[d&&count(d,'carpeta','carpetas'),shown.length-d&&count(shown.length-d,'archivo','archivos')+' · '+size(sum(shown))].filter(Boolean).join(', '):'';
  $('st2').textContent=l.length?count(l.length,'marcado','marcados')+' · '+size(sum(l)):'';
}

/* ---------- Cuántos archivos hay en cada carpeta, contando los de sus subcarpetas ---------- */
let tally=new Map(),tallyOf=null;
const cntText=n=>count(n,'archivo','archivos')+' dentro, contando las subcarpetas';
function badge(id){const b=el('b',{className:'cnt'});b.dataset.dir=id;badgeSet(b);return b}
function badgeSet(b){const n=tally.get(b.dataset.dir);b.hidden=n==null;if(n!=null){b.textContent=n.toLocaleString('es');b.title=cntText(n);b.classList.toggle('none',!n)}}
// Sale del índice, sin preguntar nada a Google por cada carpeta. Si la lista aún no está, los números aparecen en cuanto llegue
async function tallies(){
  if(!root||!tree&&(cfg.root||!valid()||!navigator.onLine))return;
  let l;try{l=await everything()}catch(e){return}
  if(l!=tallyOf){const m=new Map(links.map(f=>[f.id,0])),add=f=>{if(isDir(f)){if(!m.has(f.id))m.set(f.id,0)}else for(const t of f.trail)if(t.id)m.set(t.id,(m.get(t.id)||0)+1)};l.forEach(add);outside.forEach(add);tally=m;tallyOf=l}
  document.querySelectorAll('.cnt[data-dir]').forEach(badgeSet);
}

/* ---------- Panel lateral ---------- */
const PLACES=[['home','home','Mi unidad',()=>{online();return go([root])}],['recent','clock','Recientes',()=>recent()],['starred','star','Destacados',()=>starred()],['shared','users','Compartidos conmigo',()=>shared()],['trash','trash','Papelera',()=>bin()],['saved','offline','Guardados sin conexión',()=>{$('q').value='';return saved()}]]
  // En Android no salen; lo guardado se abre solo al entrar sin internet
  .filter(p=>PC||!['shared','saved'].includes(p[0]));
const pins=()=>(cfg.pins||[]).filter(p=>p.who==cfg.email&&!isSecret(p.name)&&!veil.has(p.id));
function side(){
  const row=(k,icon,text,fn)=>{const b=el('button',{className:'go',title:text,onclick:guard(()=>{drawer(false);return fn()})},ic(icon),el('span',{textContent:text}));b.dataset.k=k;return b};
  const num=(b,f)=>{b.append(badge(f.id));return b};
  const s=$('side'),mb=$('menubar');
  s.replaceChildren(el('button',{id:'newb',className:'pri',onclick:e=>popup(newMenu(),e.currentTarget)},ic('plus'),'Nuevo'),mb,row('vip','users','Correos preferentes',vipGo),
    // Van justo debajo de los menús, antes de «Buscar también»: es lo que más se usa
    ...(hasCam||hasMic?[el('h4',{textContent:'Herramientas rápidas'})]:[]),...(hasCam?[row('','camera','Hacer foto',takePhoto),row('','video','Grabar vídeo',takeVideo)]:[]),...(hasMic?[row('','mic','Grabar audio',tape)]:[]),MORE_);
  if(root&&pins().length)s.append(el('h4',{textContent:'Carpetas ancladas'}),...pins().map(p=>{
    const b=row('pin'+p.id,'pin',p.name,async()=>{online();await openItem(await(await api(`${API}/${p.id}?fields=${FIELDS}&supportsAllDrives=true`)).json().then(async f=>{await setVeil();if(veiled(f))throw Error('esa carpeta no está disponible en la app');return loose([f])[0]}))});
    b.oncontextmenu=e=>{e.preventDefault();popup([{i:'pin',t:'Quitar de ancladas',f:()=>pin(p)}],{x:e.clientX,y:e.clientY})};dropOn(b,p);return b;
  }));
  if(root&&links.length+asides.length)s.append(el('h4',{textContent:'Otras carpetas'}),...links.map(f=>num(row('pin'+f.id,'folder',f.name,()=>go([OUT,{id:f.id,name:f.name}])),f)),...asides.map(f=>num(row('pin'+f.id,'folder',f.name,()=>go([root,{id:f.id,name:f.name}])),f)));
  $('q').placeholder=root&&scoped()?'Buscar en '+root.name:'Buscar en todas las carpetas';
  // Antes estaban arriba, en la cabecera: aquí caben también en el móvil
  s.append(el('h4',{textContent:'Accesos'}),...PLACES.filter(p=>p[0]!='home'&&!(cfg.root&&p[0]=='shared')).map(p=>row(...p)));
  const q=me?.storageQuota;
  if(q){const p=q.limit?q.usage/q.limit:0,i=el('i');i.style.width=Math.min(100,p*100)+'%';if(p>.9)i.style.background='#e5695f';
    s.append(el('div',{id:'quota'},...(q.limit?[el('span',{className:'bar'},i)]:[]),el('small',{textContent:q.limit?`${size(q.usage)} de ${size(q.limit)} usados`:size(q.usage)+' usados'})));}
  buttons();
}
function drawer(on){watch_('side',on&&(()=>drawer(false)));$('side').classList.toggle('open',on);$('shade').hidden=!on}
function pin(f){
  const l=cfg.pins||[],has=l.some(p=>p.id==f.id&&p.who==cfg.email);
  cfg.pins=has?l.filter(p=>!(p.id==f.id&&p.who==cfg.email)):[...l,{id:f.id,name:f.name,who:cfg.email}];saveCfg();side();
}

/* ---------- Panel de detalles ---------- */
function detail(){
  const p=$('info');p.hidden=!cfg.info||!shown.length&&!sel.size&&!root;if(p.hidden)return;
  const l=[...sel.values()],f=l.length==1?l[0]:l.length?null:focusOn,close=ib('close','Cerrar detalles',()=>{cfg.info=false;saveCfg();detail();buttons()});
  if(!f){
    const x=l.length?l:shown,by=new Map();x.forEach(i=>{const k=LOOK[look(i)][3];by.set(k,(by.get(k)||0)+1)});
    p.replaceChildren(el('header',{},el('h3',{textContent:l.length?count(l.length,'elemento marcado','elementos marcados'):$('where').textContent.split('›').pop()}),close),
      facts([['Tamaño',size(x.reduce((s,i)=>s+(+i.size||0),0))+' en archivos'],...[...by].map(([k,n])=>[k,n.toLocaleString('es')])]),el('small',{textContent:l.length?'':'Marca un archivo para ver aquí su información.'}));return;
  }
  const big=picture(f,600);big.classList.add('big');const im=f.imageMediaMetadata,v=f.videoMediaMetadata,w=mode!='saved'&&mode!='trash'&&webEditor(f);
  const note=el('textarea',{value:f.description||'',placeholder:'Escribe una nota. También sirve para buscarlo.',ariaLabel:'Nota'}),
    save=el('button',{textContent:'Guardar nota',hidden:true,onclick:guard(async()=>{const t=note.value;await patch(f.id,{},{description:t});f.description=t;save.hidden=true;toast('Nota guardada')})});
  note.oninput=()=>{save.hidden=note.value==(f.description||'')};
  const total=el('dd',{},el('button',{textContent:'Calcular',onclick:guard(async()=>{total.textContent='Calculando…';const m=$('msg').textContent;const all=await under([...await locate(f),{id:f.id,name:f.name}]);say(m);total.textContent=size(all.reduce((s,x)=>s+(+x.size||0),0))+' · '+count(all.filter(x=>!isDir(x)).length,'archivo','archivos')})}));
  const d=facts([['Tipo',LOOK[look(f)][2]+(extOf(f.name)&&!isDir(f)?' ('+extOf(f.name).toUpperCase()+')':'')],isDir(f)?null:['Tamaño',f.size!=null?size(f.size):'No ocupa'],['Modificado',when(f.modifiedTime)+(f.lastModifyingUser?.displayName?' por '+f.lastModifyingUser.displayName:'')],['Creado',when(f.createdTime)],
    im?.width&&['Dimensiones',`${im.width} × ${im.height}`],im?.time&&['Foto tomada',im.time],im?.cameraModel&&['Cámara',im.cameraModel],v?.durationMillis&&['Duración',new Date(+v.durationMillis).toISOString().slice(11,19)],v?.width&&['Dimensiones',`${v.width} × ${v.height}`],
    f.owners&&['Propietario',f.owners[0].displayName||f.owners[0].emailAddress],f.shared!=null&&['Acceso',open2all(f)?'Cualquiera con el enlace':f.shared?'Compartido':'Solo tú'],!f.loose&&['Está en',f.trail?.map(t=>t.name).join(' › ')||f.path]]);
  if(isDir(f)&&mode!='trash')d.append(el('dt',{textContent:'Contenido'}),total);
  p.replaceChildren(el('header',{},el('h3',{textContent:f.name}),close),big,
    el('div',{className:'acts'},...(mode=='trash'?[]:[el('button',{textContent:'Abrir',onclick:guard(()=>(lastPaint[1].open||openItem)(f))}),w&&el('button',{textContent:'Editar en Google',title:'Abrir con '+w.name,onclick:guard(()=>openWeb(f))})].filter(Boolean))),d,...(mode=='saved'||mode=='trash'?[]:[note,save]));
}
const open2all=f=>(f.permissionIds||[]).some(i=>/^anyone/.test(i));
const facts=l=>el('dl',{},...l.filter(x=>x&&x[1]).flatMap(([k,v])=>[el('dt',{textContent:k}),el('dd',{textContent:v})]));

/* ---------- Menús ---------- */
let popFrom=null;
/* En Android, el botón Atrás cierra primero lo que esté abierto (menús, panel lateral) y después vuelve a la pantalla anterior, en vez de salir de la app */
function watch_(k,fn){watch_[k]?.destroy();watch_[k]=null;if(fn&&window.CloseWatcher){const w=watch_[k]=new CloseWatcher;w.onclose=()=>{if(watch_[k]==w){watch_[k]=null;fn()}}}}
function closePop(){watch_('pop');$('pop').hidden=true;popFrom?.setAttribute?.('aria-expanded','false');popFrom=null}
function popup(items,at){
  const p=$('pop'),again=popFrom&&popFrom==at;closePop();if(again)return;
  p.replaceChildren(...items.filter(Boolean).map(m=>m=='-'?el('hr'):el('button',{role:'menuitem',className:m.d?'bad':'',disabled:!!m.x,onclick:()=>{closePop();drawer(false);guard(m.f)()}},ic(m.c?'check':m.i),el('span',{textContent:m.t}),m.k?el('kbd',{textContent:m.k}):null)));
  p.dataset.k=items.key||'';  p.hidden=false;let x=at.x,y=at.y;
  if(x==null){const r=at.getBoundingClientRect();if(at.dataset?.menu){x=r.right+6;y=r.top}else{x=r.left;y=r.bottom+4}if(x+p.offsetWidth>innerWidth-8)x=r.right-p.offsetWidth;popFrom=at;at.setAttribute('aria-expanded','true')}
  p.style.left=Math.max(8,Math.min(x,innerWidth-p.offsetWidth-8))+'px';p.style.top=Math.max(8,Math.min(y,innerHeight-p.offsetHeight-8))+'px';
  p.querySelector('button:not(:disabled)')?.focus({preventScroll:true});watch_('pop',closePop);
}
$('pop').onkeydown=e=>{
  const l=[...$('pop').querySelectorAll('button:not(:disabled)')],i=l.indexOf(document.activeElement);
  if(e.key=='ArrowDown'||e.key=='ArrowUp'){e.preventDefault();l[(i+(e.key=='ArrowDown'?1:-1)+l.length)%l.length]?.focus()}
  else if(e.key=='Escape'){const b=popFrom;closePop();b?.focus?.()}
  else if((e.key=='ArrowRight'||e.key=='ArrowLeft')&&popFrom?.dataset.menu){const m=[...$('menubar').children].filter(b=>b.dataset.menu);m[(m.indexOf(popFrom)+(e.key=='ArrowRight'?1:-1)+m.length)%m.length].click()}
  e.stopPropagation();
};
const pickDir=()=>{online();$('dir').click()},pickFiles=()=>{online();$('file').click()};
const newMenu=()=>[...(PC?[]:[{i:'camera',t:'Hacer foto',f:takePhoto},{i:'video',t:'Grabar vídeo',f:takeVideo},{i:'mic',t:'Grabar audio',f:tape}]),{i:'folder',t:'Carpeta',k:'Mayús+N',f:newFolder},{i:'upload',t:'Subir archivos',k:'U',f:pickFiles},...(PC?[{i:'pc',t:'Subir desde Descargas del PC',f:downloads}]:[]),{i:'upload',t:'Subir una carpeta',f:pickDir},'-',{i:'text',t:'Archivo de texto',f:newText},
  ...[['doc','document','Documento de Google'],['sheet','spreadsheet','Hoja de cálculo de Google'],...(PC?[['slides','presentation','Presentación de Google']]:[])].map(([i,g,t])=>({i,t,f:()=>newGoogle(g,t)}))];
const toggle=(k,v=!cfg[k])=>()=>{cfg[k]=v;saveCfg();theme();repaint();detail()};
const MENUS={
  Archivo:()=>[...newMenu(),'-',{i:'offline',t:'Copiar al '+DEV+' lo marcado',f:()=>copyOut(chosen())},...(PC?[{i:'check',t:'Guardar sin conexión lo marcado',f:()=>keep(chosen())}]:[]),{i:'table',t:'Exportar la lista a Excel',f:csv},'-',{i:'gear',t:'Ajustes',f:settings}],
  Editar:()=>[{i:'undo',t:'Deshacer',k:'Ctrl+Z',x:!lastUndo,f:undoLast},'-',{i:'cut',t:'Cortar',k:'Ctrl+X',f:()=>take(true)},{i:'copy',t:'Copiar',k:'Ctrl+C',f:()=>take(false)},{i:'paste',t:'Pegar aquí',k:'Ctrl+V',x:!clip,f:paste},'-',{i:'edit',t:'Renombrar',k:'F2',f:()=>rename(chosen())},{i:'move',t:'Mover a…',k:'M',f:()=>move(chosen())},{i:'trash',t:'Enviar a la papelera',k:'Supr',f:()=>trash(chosen())},'-',{i:'check',t:'Marcar todo',k:'Ctrl+A',f:()=>pickAll(true)},{i:'refresh',t:'Invertir la selección',f:()=>{const s=new Set(sel.keys());shown.forEach(f=>pick(f,!s.has(f.id),true));selbar()}},{i:'close',t:'Quitar la selección',k:'Esc',f:clearSel}],
  Ver:()=>[{i:'list',t:'Lista',c:!cfg.grid,f:toggle('grid',false)},{i:'grid',t:'Cuadrícula',k:'V',c:cfg.grid,f:toggle('grid',true)},...(cfg.grid?[['s','Miniaturas pequeñas'],['m','Miniaturas medianas'],['l','Miniaturas grandes']].map(([k,t])=>({i:'image',t,c:(cfg.tile||'m')==k,f:toggle('tile',k)})):[{i:'list',t:'Filas compactas',c:cfg.dense,f:toggle('dense')}]),'-',...sortMenu(),'-',{i:'info',t:'Panel de detalles',k:'I',c:cfg.info,f:info},{i:'menu',t:'Ocultar el panel lateral',c:cfg.noside,f:toggle('noside')},{i:'image',t:'Ocultar la foto de cabecera',c:cfg.nofoto,f:toggle('nofoto')},{i:'full',t:PC?'Poner o quitar pantalla completa':'Pantalla completa',k:PC?'F11':'F',f:full},{i:'refresh',t:'Actualizar',k:'R',f:reload},'-',...THEMES.map(([k,t])=>({i:'paint',t:'Aspecto '+t.toLowerCase(),c:(cfg.theme||'dark')==k,f:toggle('theme',k)}))],
  Ir:()=>[{i:'left',t:'Atrás',k:'Alt+←',x:pos<1,f:()=>step(-1)},{i:'right',t:'Adelante',k:'Alt+→',x:pos>=hist.length-1,f:()=>step(1)},{i:'up',t:'Subir un nivel',k:'Retroceso',f:up},'-',{i:'mail',t:'Correo',f:mailGo},{i:'users',t:'Correos preferentes',f:vipGo},...PLACES.map(p=>({i:p[1],t:p[2],f:p[3]})),...(pins().length?['-',...pins().map(p=>({i:'pin',t:p.name,f:()=>[...document.querySelectorAll('#side .go')].find(b=>b.dataset.k=='pin'+p.id)?.click()}))]:[])],
  'Búsquedas':()=>topicMenu(),
  Herramientas:()=>TOOLS,
  Ayuda:()=>[{i:'search',t:'Buscar una acción…',k:'Ctrl+K',f:palette},{i:'key',t:'Atajos de teclado',k:'?',f:keys}]
};
const sortMenu=()=>SORTS.map(([k,t])=>({i:'sort',t:'Ordenar por '+t.toLowerCase()+((cfg.sort||'name')==k?cfg.flip?' (al revés)':'':''),c:(cfg.sort||'name')==k,f:()=>sortBy(k)}));
$('menubar').append(...Object.keys(MENUS).map(k=>{
  const b=el('button',{className:'go',onclick:()=>popup(MENUS[k](),b)},ic({Archivo:'folder',Editar:'edit',Ver:'grid',Ir:'right','Búsquedas':'search',Herramientas:'tidy'}[k]||'info'),el('span',{textContent:k}),el('i',{textContent:'›'}));b.dataset.menu=k;b.setAttribute('role','menuitem');b.setAttribute('aria-haspopup','true');return b;
}));
function info(){cfg.info=!cfg.info;saveCfg();detail();buttons()}
// Cierra la app. Si queda algo subiéndose, avisa antes
async function quit(){
  if(busy&&await ask('Hay una tarea en marcha','Si sales ahora, se quedará a medias.',[['Salir de todas formas','go'],['Seguir en la app','no']])!='go')return;
  if(W?.dirty&&await ask('Tienes un correo a medias','Si sales ahora, se pierde.',[['Guardarlo en Borradores y salir','save'],['Salir sin guardarlo','go']]).then(async a=>{if(a=='save')await draftSave(true);return!a}))return;
  hush();window.close();setTimeout(()=>PC?toast('El navegador no deja cerrar esta ventana desde aquí. Ciérrala con Alt+F4.'):bye(),900);
}
/* Chrome no deja que una app se cierre sola si el visor de Google ha navegado por dentro (cuenta como historial) y eso no se puede deshacer.
   En ese caso se enseña una pantalla de salida, y al volver a la app se empieza desde el inicio. */
function bye(){
  if($('bye'))return;closePop();drawer(false);watch_('nav');
  const back=()=>{document.removeEventListener('visibilitychange',seen_);b.remove();if(root&&valid()){pos=-1;guard(()=>go([root]))()}else track()};
  const seen_=()=>{if(!document.hidden)back()};
  const b=el('div',{id:'bye',role:'dialog'},ic('power'),el('h2',{textContent:'Ya puedes salir'}),
    el('p',{textContent:'Desliza el dedo desde el borde de abajo hacia arriba. Si salen los botones de Android, pulsa el de Inicio (el del centro).'}),
    el('button',{textContent:'Volver a la aplicación',onclick:back}));
  document.body.append(b);b.lastChild.focus();document.addEventListener('visibilitychange',seen_);
}
// En el PC la app arranca ya a pantalla completa (la pone Chrome, no la página) y de esa solo se sale con F11
const full=()=>document.fullscreenElement?document.exitFullscreen():PC&&matchMedia('(display-mode: fullscreen)').matches?toast('Pulsa F11 para salir de la pantalla completa. Arriba saldrán los botones de minimizar y cerrar. Con F11 otra vez, vuelve.'):document.documentElement.requestFullscreen();
function itemMenu(f,opt={}){
  if(sel.size>1&&sel.has(f.id)&&mode!='saved'&&mode!='trash')return[{i:'offline',t:'Copiar al '+DEV,f:()=>copyOut(chosen())},{i:'check',t:'Guardar sin conexión',f:()=>keep(chosen())},...(sel.size&&!chosen().some(isDir)?[{i:'mail',t:'Enviar por correo',f:()=>mailFiles(chosen())}]:[]),'-',{i:'cut',t:'Cortar',f:()=>take(true)},{i:'copy',t:'Copiar',f:()=>take(false)},{i:'move',t:'Mover a…',f:()=>move(chosen())},{i:'edit',t:'Renombrar en lote',f:()=>rename(chosen())},{i:'star',t:'Destacar',f:()=>star(chosen(),true)},{i:'pin',t:'Añadir a una búsqueda…',f:()=>tagTo(chosen())},'-',{i:'trash',t:'Enviar a la papelera',d:true,f:()=>trash(chosen())}];
  if(mode=='saved')return[{i:'open',t:'Abrir',f:()=>view(f)},{i:'trash',t:'Quitar de guardados',d:true,f:()=>forget([f])}];
  if(mode=='trash')return[{i:'undo',t:'Restaurar',f:()=>restore([f])}];
  const d=isDir(f),t=f.mimeType==LINK&&!f.shortcutDetails?.targetId?f:target(f),g=gtype(t),file=!isDir(t)&&(!g||EXPORT[g]),w=webEditor(f);
  return[{i:'open',t:'Abrir',f:()=>(opt.open||openItem)(f)},w&&{i:look(f)=='text'?'doc':look(f),t:w.convert?'Convertir y abrir con '+w.name:'Abrir con '+w.name,f:()=>openWeb(f)},{i:'info',t:'Detalles',f:()=>{clearSel();focusOn=f;cfg.info=true;saveCfg();detail();buttons()}},mode!='folder'&&{i:'folder',t:'Ir a su carpeta',f:async()=>{const p=await locate(f);await(p.length==1&&p[0].view?p[0].view():go(p));const x=shown.find(s=>s.id==f.id);if(x)pick(x,true)}},'-',
    file&&{i:'offline',t:g?'Descargar en PDF':'Descargar',f:()=>saveAs(f)},file&&g&&{i:'offline',t:'Descargar como '+EXPORT[g][2],f:()=>saveAs(f,true)},d&&window.showDirectoryPicker&&{i:'offline',t:'Copiar la carpeta al PC',f:()=>copyOut([f])},(file||d)&&{i:'check',t:'Guardar sin conexión',f:()=>keep([f])},file&&{i:'mail',t:'Enviar por correo',f:()=>mailFiles([f])},look(f)=='zip'&&extOf(f.name)=='zip'&&{i:'zip',t:'Descomprimir en Drive',f:()=>unpack(f)},'-',
    {i:'cut',t:'Cortar',f:()=>take(true,[f])},!d&&{i:'copy',t:'Copiar',f:()=>take(false,[f])},{i:'move',t:'Mover a…',f:()=>move([f])},{i:'edit',t:'Renombrar',f:()=>rename([f])},{i:'star',t:f.starred?'Quitar de destacados':'Destacar',f:()=>star([f],!f.starred)},{i:'pin',t:'Añadir a una búsqueda…',f:()=>tagTo([f])},d&&{i:'pin',t:pins().some(p=>p.id==f.id)?'Quitar de ancladas':'Anclar en el panel',f:()=>pin(f)},d&&{i:'paint',t:'Color de la carpeta',f:()=>color(f)},'-',
    {i:'users',t:'Quién tiene acceso',f:()=>access(f)},!d&&!g&&f.mimeType!=LINK&&{i:'history',t:'Versiones anteriores',f:()=>versions(f)},f.webViewLink&&{i:'link',t:'Copiar enlace',f:async()=>{await navigator.clipboard.writeText(f.webViewLink);toast('Enlace copiado. Solo lo abrirá quien tenga permiso.')}},f.webViewLink&&{i:'open',t:'Ver en Google Drive',f:()=>{window.open(withAcct(f.webViewLink),'_blank','noopener')}},'-',{i:'trash',t:'Enviar a la papelera',d:true,f:()=>trash([f])}];
}
function palette(){
  const all=Object.entries(MENUS).flatMap(([k,m])=>m().filter(x=>x&&x!='-'&&!x.x).map(x=>({...x,s:k}))),q=el('input',{type:'search',placeholder:'Escribe qué quieres hacer',ariaLabel:'Acción'}),box=el('div',{className:'cmds'});let l=[],i=0;
  const draw=()=>{const w=fold(q.value).split(/\s+/);l=all.filter(x=>w.every(p=>fold(x.s+' '+x.t).includes(p)));i=Math.max(0,Math.min(i,l.length-1));box.replaceChildren(...l.map((x,j)=>el('button',{className:'cmd'+(i==j?' on':''),textContent:x.t+(x.k?'   ·   '+x.k:''),onclick:()=>{$('dlg').close();guard(x.f)()}})));box.children[i]?.scrollIntoView({block:'nearest'})};
  q.oninput=()=>{i=0;draw()};q.onkeydown=e=>{if(e.key=='ArrowDown'||e.key=='ArrowUp'){e.preventDefault();i+=e.key=='ArrowDown'?1:-1;draw()}else if(e.key=='Enter'){e.preventDefault();box.children[i]?.click()}};
  dialog('¿Qué quieres hacer?',[q,box]);draw();q.focus();
}
function keys(){
  dialog('Atajos de teclado',[facts([['F11','Quitar o poner la pantalla completa'],['Windows+D','Minimizar todo y ver el escritorio'],['Alt+F4','Cerrar la aplicación'],['/','Buscar'],['Ctrl+K','Buscar una acción'],['Clic derecho','Opciones de un archivo'],['Ctrl o Mayús + clic','Marcar varios'],['Flechas','Moverse por la lista'],['Intro','Abrir'],['F2','Renombrar'],['Supr','A la papelera'],['Ctrl+Z','Deshacer'],['Ctrl+X, C, V','Cortar, copiar y pegar'],['Ctrl+V','También sube una captura o archivos copiados'],['Alt+← y Alt+→','Atrás y adelante'],['Retroceso','Subir un nivel'],['U y Mayús+N','Subir archivos y nueva carpeta'],['V, I, F, R','Cuadrícula, detalles, pantalla completa, actualizar'],['En la vista previa','← → cambia de archivo, + y − amplían, R gira, espacio inicia el pase de fotos']])]);
  const d=$('dlg').querySelector('dl');d.style.cssText='display:grid;grid-template-columns:auto 1fr;gap:8px 18px;margin:0 0 12px';d.querySelectorAll('dd').forEach(x=>{x.style.margin=0});
}

/* ---------- Diálogos y tareas largas ---------- */
function dialog(title,items,close='Cerrar'){
  const d=$('dlg');d.replaceChildren(el('h3',{textContent:title}),...items.filter(k=>k!=null));
  if(close)d.append(btn(close,()=>{}));
  // En pantalla táctil, que el teclado no salte solo al abrir un diálogo
  const quieto=!PC&&!d.open;
  if(!d.open)d.showModal();if(quieto){d.tabIndex=-1;d.focus()}
}
const btn=(text,fn,keepOpen)=>el('button',{type:'button',textContent:text,onclick:guard(async()=>{if(!keepOpen)$('dlg').close();await fn()})});
const para=t=>el('p',{textContent:t});
function ask(title,text,options){
  return new Promise(ok=>{
    dialog(title,[para(text),...options.map(([label,v])=>btn(label,()=>ok(v)))],'Cancelar');
    // Si se abre desde otro diálogo, llega tarde el cierre del anterior: se ignora
    const d=$('dlg'),end=()=>{if(d.open)return;d.removeEventListener('close',end);setTimeout(()=>ok(null))};d.addEventListener('close',end);
  });
}
const progress=(text,p)=>{$('jobt').textContent=text;if(p!=null)$('jobp').value=p};
async function run(title,items,fn,parallel=1){
  if(busy)throw Error('espera a que termine la tarea en curso ('+busy+')');
  busy=title;stop=false;const ok=[],bad=[];let i=0;$('job').hidden=false;progress(title+'…',0);
  const worker=async()=>{
    while(i<items.length&&!stop){
      const x=items[i++];progress(`${title}: ${i} de ${items.length} · ${x.name}`,(ok.length+bad.length)/items.length);
      try{ok.push([x,await fn(x)])}catch(e){if(!stop)bad.push([x,e])}
    }
  };
  try{await Promise.all(Array.from({length:parallel},worker))}finally{busy='';$('job').hidden=true}
  return{ok,bad,stopped:stop};
}
function report(r,text,undo){
  let t=text;
  if(r.bad.length)t+=`. ${count(r.bad.length,'error','errores')}: ${r.bad[0][0].name} (${r.bad[0][1].message})`;
  if(r.stopped)t+='. Cancelado antes de terminar';
  toast(t,r.ok.length?undo:null);
}
const undoWith=(title,ok,fn)=>async()=>{const r=await run(title,ok.map(([x])=>x),fn);await reload();report(r,'Deshecho')};

/* ---------- Descargar, ver y copiar al dispositivo ---------- */
const gtype=f=>f.mimeType.startsWith(GA)?f.mimeType.slice(GA.length):'';
function source(f,office){
  const g=gtype(f);
  if(!g)return{url:`${API}/${f.id}?alt=media&supportsAllDrives=true`,name:f.name,type:f.mimeType};
  if(!EXPORT[g])throw Error('este tipo de documento solo se puede abrir en Google Drive');
  const[ext,type]=office?EXPORT[g]:['pdf','application/pdf'];
  return{url:`${API}/${f.id}/export?mimeType=${encodeURIComponent(type)}`,name:f.name+'.'+ext,type};
}
async function download(f0){
  const f=target(f0),s=source(f);
  const blob=await(await api(s.url)).blob();
  return{id:f.id,name:s.name,mimeType:blob.type||s.type,path:pathOf(f0),modifiedTime:f0.mimeType==LINK?'':f.modifiedTime,size:blob.size,blob};
}
async function saveAs(f0,office){
  const s=source(target(f0),office);
  if(window.showSaveFilePicker){
    const h=await showSaveFilePicker({suggestedName:clean(s.name)});
    const r=await run('Descargando',[{name:s.name}],async()=>{await(await api(s.url)).body.pipeTo(await h.createWritable())});
    report(r,r.ok.length?'Descargado: '+s.name:'No se ha descargado');
  }else{
    const r=await run('Descargando',[{name:s.name}],async()=>(await api(s.url)).blob());
    if(r.ok.length)saveBlob(r.ok[0][1],s.name);else report(r,'No se ha descargado');
  }
}
function saveBlob(blob,name){
  const url=URL.createObjectURL(blob);el('a',{href:url,download:name}).click();setTimeout(()=>URL.revokeObjectURL(url),60000);
}

/* ---------- Visor ---------- */
let V=null;const seen=new Map();
/* Con varias cuentas abiertas en el navegador, Google usa la primera salvo que se le diga cuál */
function withAcct(u){if(!u||!+cfg.au)return u;const x=new URL(u);x.searchParams.set('authuser',cfg.au);return x.href}
const driveLink=f=>el('a',{className:'b',href:withAcct(f.webViewLink||'https://drive.google.com/open?id='+f.id),target:'_blank',rel:'noopener',textContent:'Ver en Google Drive'});
/* Descarga con progreso y guarda los últimos abiertos para volver al instante */
async function grab(f0,signal,tick){
  if(f0.blob)return f0;
  const key=f0.id+(f0.modifiedTime||'');if(seen.has(key))return seen.get(key);
  const f=target(f0),s=source(f),r=await api(s.url,{signal}),parts=[];let got=0;
  if(tick&&r.body){const rd=r.body.getReader();for(;;){const{done,value}=await rd.read();if(done)break;parts.push(value);got+=value.length;tick(got,+f.size)}}else parts.push(await r.blob());
  const blob=new Blob(parts,{type:r.headers.get('Content-Type')||s.type}),x={name:s.name,mimeType:blob.type,blob};
  if(blob.size<4e7){seen.set(key,x);let sum=0;for(const k of[...seen.keys()].reverse())if((sum+=seen.get(k).blob.size)>(PC?15e7:6e7))seen.delete(k)}
  return x;
}
/* Visor de Google dentro de la app: vale para lo que el navegador no sabe mostrar (en Android, tampoco los PDF).
   No se usa un enlace a Google porque en Android abre sus aplicaciones, que preguntan siempre por la cuenta. */
const OLD=/^(doc|dot|rtf|odt|ott|ods|ots|odp|xls|xlt|ppt|pps|pot)$/;
const byGoogle=f=>{if(f.blob||!navigator.onLine)return false;const t=target(f),g=gtype(t);return g?!!EXPORT[g]&&(!PC||g=='spreadsheet'):+t.size>BIG||OLD.test(extOf(t.name||f.name))||!PC&&(look(f)=='pdf'||t.mimeType=='application/pdf')};
const frame=f=>{const u=new URL(`https://drive.google.com/file/d/${target(f).id}/preview`);if(cfg.email)u.searchParams.set('authuser',cfg.email);return el('iframe',{title:f.name,src:u.href,allow:'autoplay; fullscreen',allowFullscreen:true})};
async function view(f,edit){
  const list=shown.includes(f)?shown.filter(s=>mimeOf(s)&&mimeOf(s)!=FOLDER):[f];
  V={list,i:list.indexOf(f),urls:[]};if(!$('viewer').open){$('viewer').showModal();$('viewer').append($('low'))}
  await showItem(edit);
}
function closeViewer(){$('viewer').close();tidyViewer()}
function tidyViewer(){if(!V)return;playing(false);V.ctl?.abort();V.urls.forEach(u=>URL.revokeObjectURL(u));V=null;$('vs').replaceChildren();document.body.append($('low'))}
$('viewer').addEventListener('cancel',e=>{e.preventDefault();guard(leave)(closeViewer)});
// El aviso de cierre llega tarde: si ya hay otra vista abierta, no se toca
$('viewer').addEventListener('close',()=>{if(!$('viewer').open)tidyViewer()});
async function leave(next){
  if(V?.dirty&&!await ask('Hay cambios sin guardar','Si sigues, se pierde lo que has escrito.',[['Descartar los cambios',true]]))return;
  if(V)V.dirty=false;await next();
}
const turn=d=>leave(()=>{if(!V)return;const i=V.i+d;if(i<0||i>=V.list.length)return playing(false);V.i=i;return showItem()});
const urlOf=b=>{const u=URL.createObjectURL(b);V.urls.push(u);return u};
const centre=(...k)=>el('div',{className:'mid'},...k);
async function showItem(edit){
  const v=V,f=v.list[v.i],s=$('vs'),k=look(f);v.ctl?.abort();v.ctl=new AbortController();v.urls.splice(0).forEach(u=>URL.revokeObjectURL(u));v.x=null;v.img=null;v.dirty=false;
  const signal=v.ctl.signal,mine=()=>V==v&&!signal.aborted,bar=el('progress',{max:1}),load=centre(ic(LOOK[k][0]),el('span',{textContent:'Abriendo…'}),bar);
  head(f);strip();
  const arrows=()=>[v.i>0&&nav('vprev','left','Anterior',-1),v.i<v.list.length-1&&nav('vnext','right','Siguiente',1)].filter(Boolean);
  const put=(...e)=>s.replaceChildren(...e,...arrows());
  put(k=='image'&&f.thumbnailLink?el('img',{className:'wait',src:thumb(f,800),referrerPolicy:'no-referrer',alt:''}):load);
  try{
    const t=f.blob?f:target(f),g=f.blob?'':gtype(t);
    if(g&&!EXPORT[g])return put(centre(ic(LOOK[k][0]),el('p',{textContent:'Este documento solo se puede abrir en Google Drive.'}),driveLink(f)));
    if(byGoogle(f)){
      put(frame(f));
      // Aparte se descarga, para poder guardarlo o compartirlo
      if(!(+t.size>3e7))grab(f,signal).then(x=>{if(mine()){v.x=x;head(f)}}).catch(()=>{});
      return;
    }
    if(!f.blob&&+t.size>BIG)return put(centre(ic(LOOK[k][0]),el('p',{textContent:'Ocupa '+size(t.size)+'. Es demasiado grande para la vista previa.'}),el('button',{textContent:'Descargar',onclick:guard(()=>saveAs(f))}),driveLink(f)));
    const x=await grab(f,signal,(a,b)=>{if(b)bar.value=a/b});if(!mine())return;v.x=x;
    const e=await render(x,f);if(!mine())return;put(...[e].flat());head(f);
    if(edit===true)editText();
    const n=v.list[v.i+1];if(n&&!n.blob&&look(n)=='image'&&+n.size<2e7)grab(n,signal).catch(()=>{});
    // Los de al lado, si son ligeros, se adelantan para que salgan al instante
    if(!navigator.connection?.saveData)for(const a of[v.list[v.i+1],v.list[v.i-1]])if(a&&a!=n&&!a.blob&&+a.size<5e6&&!byGoogle(a)||a&&a==n&&look(a)!='image'&&+a.size<5e6&&!byGoogle(a))grab(a,signal).catch(()=>{});
    if(v.play)v.timer=setTimeout(()=>guard(turn)(1),4000);
  }catch(e){if(!mine())return;put(centre(ic(LOOK[k][0]),el('p',{textContent:'No se ha podido abrir: '+e.message}),f.blob?'':driveLink(f)))}
}
const nav=(id,icon,text,d)=>{const b=ib(icon,text,()=>turn(d));b.id=id;b.classList.add('nav');return b};
function head(f){
  const v=V,x=v.x,w=!f.blob&&f.mimeType&&mode!='trash'&&webEditor(f),b=[];
  $('vt').replaceChildren(el('strong',{textContent:f.name}),el('small',{textContent:(v.list.length>1?`${v.i+1} de ${v.list.length}`:'')+(f.size?' · '+size(f.size):'')}));
  if(v.img)b.push(ib('minus','Alejar',()=>zoom(1/1.4)),ib('plus','Ampliar',()=>zoom(1.4)),ib('turn','Girar',()=>rotate()),ib('play','Pase de fotos',()=>playing(true)));
  if(x&&!f.blob&&['text','code'].includes(look(f))&&mode!='trash')b.push(v.editing?el('button',{className:'pri',textContent:'Guardar',onclick:guard(saveText)}):ib('edit','Editar',editText));
  if(w)b.push(el('button',{textContent:'Editar en Google',title:'Abrir con '+w.name,onclick:guard(()=>openWeb(f))}));
  if(x){
    b.push(ib('offline','Guardar en el dispositivo',()=>saveBlob(x.blob,x.name)));
    const file=new File([x.blob],x.name,{type:x.mimeType});if(navigator.canShare?.({files:[file]}))b.push(ib('share','Compartir',()=>navigator.share({files:[file]})));
  }
  if(!f.blob&&mode!='trash')b.push(ib('trash','Enviar a la papelera',async()=>{if(await trash([f]))closeViewer()}));
  b.push(ib('close','Cerrar',()=>leave(closeViewer)));$('vb').style.cssText='display:flex;gap:4px;align-items:center';$('vb').replaceChildren(...b);
}
function strip(){
  const v=V,from=Math.max(0,v.i-15);$('vf').hidden=v.list.length<2;
  $('vf').replaceChildren(...v.list.slice(from,from+31).map((f,j)=>el('button',{className:from+j==v.i?'on':'',title:f.name,ariaLabel:f.name,onclick:()=>guard(turn)(from+j-v.i)},picture(f,120))));
  $('vf').querySelector('.on')?.scrollIntoView({inline:'center',block:'nearest'});
}
function playing(on){
  if(!V)return $('viewer').classList.remove('play');clearTimeout(V.timer);V.play=on;$('viewer').classList.toggle('play',on);
  if(on){V.list=V.list.filter((f,i)=>i==V.i||look(f)=='image');V.i=V.list.findIndex(f=>f.id==V.x0);if(V.i<0)V.i=0;V.timer=setTimeout(()=>guard(turn)(1),4000)}
}
/* Ampliar, mover y girar imágenes, también con dos dedos */
function zoom(k){const z=V?.img;if(!z)return;z.k=Math.max(1,Math.min(12,z.k*k));if(z.k==1)z.x=z.y=0;place()}
function rotate(){const z=V?.img;if(z){z.r+=90;place()}}
function place(){const z=V.img,s=$('vs'),fit=z.r%180?Math.min(1,s.clientHeight/z.e.offsetWidth,s.clientWidth/z.e.offsetHeight):1;z.e.style.transform=`translate(${z.x}px,${z.y}px) scale(${z.k*fit}) rotate(${z.r}deg)`}
function picturePane(e){
  const z=V.img={e,k:1,x:0,y:0,r:0},p=new Map();let gap=0;
  e.onwheel=ev=>{ev.preventDefault();zoom(ev.deltaY<0?1.2:1/1.2)};e.ondblclick=()=>zoom(z.k>1?.01:2.5);e.draggable=false;
  e.onpointerdown=ev=>{e.setPointerCapture(ev.pointerId);p.set(ev.pointerId,ev);gap=0};e.onpointerup=e.onpointercancel=ev=>{
    const a=p.get(ev.pointerId);p.delete(ev.pointerId);gap=0;if(a&&ev.pointerType=='touch'&&z.k==1&&!p.size&&Math.abs(ev.clientX-z.sx)>70)guard(turn)(ev.clientX<z.sx?1:-1)};
  e.addEventListener('pointerdown',ev=>{if(p.size==1)z.sx=ev.clientX});
  e.onpointermove=ev=>{
    const a=p.get(ev.pointerId);if(!a)return;p.set(ev.pointerId,ev);
    if(p.size==2){const[b,c]=[...p.values()],d=Math.hypot(b.clientX-c.clientX,b.clientY-c.clientY);if(gap)zoom(d/gap);gap=d}
    else if(z.k>1){z.x+=ev.clientX-a.clientX;z.y+=ev.clientY-a.clientY;place()}
  };
}
const paper=(...k)=>el('div',{className:'paper',tabIndex:0},...k);
function decode(buf){try{return new TextDecoder('utf-8',{fatal:true}).decode(buf)}catch(e){return new TextDecoder('windows-1252').decode(buf)}}
const aside=t=>el('p',{},el('small',{textContent:t}));
async function render(x,f){
  const k=x.mimeType=='application/pdf'?'pdf':look({...f,name:x.name,mimeType:f.blob?x.mimeType:mimeOf(f)}),e=extOf(x.name),b=x.blob;V.x0=f.id;
  const poster=why=>f.thumbnailLink?[el('img',{src:thumb(f,1600),referrerPolicy:'no-referrer',alt:x.name,title:why})]:[centre(ic(LOOK[k][0]),el('p',{textContent:why}),f.blob?'':driveLink(f))];
  if(k=='image'){
    const im=el('img',{alt:x.name,src:urlOf(b)});try{await im.decode()}catch(err){return poster('El navegador no puede mostrar este formato; esta es la miniatura de Google.')}
    picturePane(im);return im;
  }
  if(k=='video'||k=='audio')return el(k,{controls:true,autoplay:true,src:urlOf(b)});
  if(k=='pdf'&&!PC)return centre(ic('pdf'),el('p',{textContent:'Este PDF se abre con el lector de la tablet o del móvil.'}),el('button',{className:'pri',textContent:'Abrir',onclick:()=>saveBlob(b,x.name)}));
  if(k=='pdf')return el('iframe',{title:x.name,src:urlOf(new Blob([b],{type:'application/pdf'}))});
  if(e=='csv'||e=='tsv')return csvView(decode(await b.arrayBuffer()),e);
  if(k=='text'||k=='code'){
    if(b.size>3e6)return centre(ic('doc'),el('p',{textContent:'El texto es demasiado largo para mostrarlo.'}));
    let t=decode(await b.arrayBuffer());V.text=t;
    if(e=='md')return markdown(t);
    if(e=='json')try{t=JSON.stringify(JSON.parse(t),null,2)}catch(err){}
    return paper(el('pre',{textContent:t}));
  }
  if(e=='zip')return zipView(await unzip(b),f);
  try{
    if(/^doc[xm]$|^dotx$/.test(e))return await docxView(await unzip(b));
    if(/^xls[xm]$|^xltx$/.test(e))return await xlsxView(await unzip(b));
    if(/^(ppt|pps|pot)[xm]$/.test(e))return await pptxView(await unzip(b),f);
  }catch(err){return poster('No se ha podido leer el contenido: '+err.message)}
  return poster('No hay vista previa para este tipo de archivo.');
}

/* Textos: Markdown, tablas y edición */
function inline(t){
  const out=[];let m;const re=/`([^`]+)`|\*\*(.+?)\*\*|\*([^*\s][^*]*)\*|\[([^\]]+)\]\((https?:[^)\s]+)\)/;
  while((m=re.exec(t))){if(m.index)out.push(t.slice(0,m.index));out.push(m[1]?el('code',{textContent:m[1]}):m[2]?el('strong',{},...inline(m[2])):m[3]?el('em',{},...inline(m[3])):el('a',{href:m[5],target:'_blank',rel:'noopener noreferrer',textContent:m[4]}));t=t.slice(m.index+m[0].length)}
  if(t)out.push(t);return out;
}
function markdown(t){
  const p=paper(),l=t.split(/\r?\n/);let i=0;
  const cells=r=>r.trim().replace(/^\||\|$/g,'').split('|').map(c=>c.trim());
  while(i<l.length){
    const r=l[i];let m;
    if(/^```/.test(r)){const c=[];while(++i<l.length&&!/^```/.test(l[i]))c.push(l[i]);i++;p.append(el('pre',{},el('code',{textContent:c.join('\n')})))}
    else if((m=r.match(/^(#{1,6})\s+(.*)/))){p.append(el('h'+m[1].length,{},...inline(m[2])));i++}
    else if(/^\s*([-*_])(\s*\1){2,}\s*$/.test(r)){p.append(el('hr'));i++}
    else if(/^>/.test(r)){const c=[];while(i<l.length&&/^>/.test(l[i]))c.push(l[i++].replace(/^>\s?/,''));p.append(el('blockquote',{},...inline(c.join('\n'))))}
    else if(/^\s*([-*+]|\d+[.)])\s/.test(r)){const u=el(/^\s*\d/.test(r)?'ol':'ul');while(i<l.length&&/^\s*([-*+]|\d+[.)])\s/.test(l[i])){const li=el('li',{},...inline(l[i].replace(/^\s*([-*+]|\d+[.)])\s+/,'').replace(/^\[ \]/,'☐').replace(/^\[x\]/i,'☑')));li.style.marginLeft=l[i].match(/^\s*/)[0].length*8+'px';u.append(li);i++}p.append(u)}
    else if(/\|/.test(r)&&/^[\s|:-]+$/.test(l[i+1]||'')&&/-/.test(l[i+1])){const rows=[cells(r)];i+=2;while(i<l.length&&/\|/.test(l[i]))rows.push(cells(l[i++]));p.append(table(rows))}
    else if(!r.trim())i++;
    else{const c=[r];i++;while(i<l.length&&l[i].trim()&&!/^(#|>|```|\s*[-*+]\s|\s*\d+[.)]\s)/.test(l[i]))c.push(l[i++]);p.append(el('p',{},...inline(c.join('\n'))))}
  }
  return p;
}
const table=(rows,h=true)=>el('table',{},...rows.map((r,i)=>el('tr',{},...r.map(c=>el(h&&!i?'th':'td',{textContent:c??''})))));
function parseCsv(t,sep){
  const rows=[];let r=[],c='',q=false;
  for(let i=0;i<t.length;i++){const a=t[i];
    if(q){if(a=='"'){if(t[i+1]=='"'){c+='"';i++}else q=false}else c+=a}
    else if(a=='"'&&!c)q=true;else if(a==sep){r.push(c);c=''}else if(a=='\n'){r.push(c.replace(/\r$/,''));rows.push(r);r=[];c='';if(rows.length>2000)break}else c+=a}
  if(c||r.length){r.push(c);rows.push(r)}return rows;
}
function csvView(t,e){
  const first=t.split('\n',1)[0],sep=e=='tsv'?'\t':[';',',','\t'].sort((a,b)=>first.split(b).length-first.split(a).length)[0],rows=parseCsv(t,sep);
  const p=paper(rows.length>2000?aside('Se muestran las primeras 2000 filas.'):null,table(rows.slice(0,2000)));p.classList.add('w');return p;
}
function editText(){
  const t=V.text??'',a=el('textarea',{value:t.replace(/\r\n/g,'\n'),ariaLabel:'Texto',spellcheck:false}),v=V;v.editing=a;v.dirty=false;a.oninput=()=>{v.dirty=true};
  a.onkeydown=e=>{e.stopPropagation();if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()=='s'){e.preventDefault();guard(saveText)()}else if(e.key=='Escape'){e.preventDefault();guard(leave)(closeViewer)}};
  $('vs').replaceChildren(a);head(v.list[v.i]);a.focus();
}
async function saveText(){
  const v=V,f=v.list[v.i],t=target(f);let text=v.editing.value;if(/\r\n/.test(v.text))text=text.replace(/\n/g,'\r\n');
  const now=await(await api(`${API}/${t.id}?fields=modifiedTime&supportsAllDrives=true`)).json();
  if(f.mimeType!=LINK&&now.modifiedTime!=f.modifiedTime&&!await ask('El archivo ha cambiado','Alguien lo ha modificado en Drive desde que lo abriste. Si guardas, tu texto sustituye esa versión (quedará en «Versiones anteriores»).',[['Guardar el mío',true]]))return;
  const r=await run('Guardando',[f],()=>sendFile(new File([text],f.name,{type:t.mimeType,lastModified:Date.now()}),null,t.id,()=>{}));
  if(r.bad.length)throw r.bad[0][1];if(!r.ok.length)return;
  const n=await(await api(`${API}/${t.id}?fields=modifiedTime,size&supportsAllDrives=true`)).json();if(f.mimeType!=LINK)Object.assign(f,n);
  v.text=text;tree=null;toast('Guardado en Drive');
  if(V==v){v.dirty=v.editing.value.replace(/\n/g,'')!=text.replace(/\r?\n/g,'');v.x={...v.x,blob:new Blob([text],{type:t.mimeType})}}
}

/* ZIP y documentos de Office (que por dentro son ZIP) */
async function unzip(blob){
  const u=new Uint8Array(await blob.arrayBuffer()),d=new DataView(u.buffer);let p=u.length-22;
  while(p>=0&&d.getUint32(p,true)!=0x06054b50)p--;if(p<0)throw Error('el ZIP está dañado o no es válido');
  const n=d.getUint16(p+10,true),out=new Map();let o=d.getUint32(p+16,true);if(o==0xffffffff||n==0xffff)throw Error('este ZIP es demasiado grande para abrirlo aquí');
  for(let i=0;i<n;i++){
    if(d.getUint32(o,true)!=0x02014b50)throw Error('el ZIP está dañado');
    const flag=d.getUint16(o+8,true),how=d.getUint16(o+10,true),packed=d.getUint32(o+20,true),full=d.getUint32(o+24,true),a=d.getUint16(o+28,true),b=d.getUint16(o+30,true),c=d.getUint16(o+32,true),at=d.getUint32(o+42,true);
    const name=decode(u.subarray(o+46,o+46+a)).replaceAll('\\','/');o+=46+a+b+c;if(name.endsWith('/'))continue;
    out.set(name,{name,size:full,blob:async()=>{
      if(flag&1)throw Error('está protegido con contraseña');
      const s=at+30+d.getUint16(at+26,true)+d.getUint16(at+28,true),raw=new Blob([u.subarray(s,s+packed)]);
      if(how==0)return raw;if(how!=8)throw Error('usa una compresión que no se puede abrir aquí');
      const rd=raw.stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(),parts=[];let got=0;
      for(;;){const{done,value}=await rd.read();if(done)break;got+=value.length;if(got>full){rd.cancel();throw Error('el contenido no coincide con lo que declara el ZIP')}parts.push(value)}
      return new Blob(parts);
    }});
  }
  return out;
}
function zipView(z,f){
  const l=[...z.values()];
  return paper(el('h3',{textContent:count(l.length,'archivo','archivos')+' · '+size(l.reduce((s,x)=>s+x.size,0))+' al descomprimir'}),f.blob||mode=='trash'?null:el('button',{className:'pri',textContent:'Descomprimir en Drive',onclick:guard(()=>{closeViewer();return unpack(f)})}),
    el('table',{},...l.slice(0,1000).map(x=>el('tr',{},el('td',{textContent:x.name}),el('td',{textContent:size(x.size)}),el('td',{},el('button',{textContent:'Guardar',onclick:guard(async()=>saveBlob(await x.blob(),x.name.split('/').pop()))}))))),l.length>1000?aside('Se muestran los primeros 1000.'):null);
}
async function unpack(f){
  if(+f.size>BIG)throw Error('el ZIP es demasiado grande para descomprimirlo aquí');
  toast('Leyendo '+f.name+'…');const l=[...(await unzip((await grab(f)).blob)).values()],total=l.reduce((s,x)=>s+x.size,0);
  if(total>1e9)throw Error('descomprimido ocupa '+size(total)+' y no cabe en memoria');
  const trail=await locate(f),base=trail[trail.length-1],where=base.id?base:here(),folder=f.name.replace(/\.zip$/i,'');
  if(!await ask('Descomprimir en Drive',`Se subirán ${count(l.length,'archivo','archivos')} (${size(total)}) a la carpeta «${folder}», dentro de «${where.name}».`,[['Descomprimir',true]]))return;
  const items=[];for(const x of l)items.push({file:new File([await x.blob()],x.name.split('/').pop(),{lastModified:Date.now()}),dirs:[folder,...x.name.split('/').slice(0,-1).filter(d=>d&&d!='.'&&d!='..')]});
  await upload(items,where);
}
const xml=async(z,n)=>{const e=z.get(n);return e?new DOMParser().parseFromString(decode(await(await e.blob()).arrayBuffer()),'text/xml'):null};
const all=(n,t)=>n?[...n.getElementsByTagNameNS('*',t)]:[];
const kid=(n,t)=>[...(n?.children||[])].find(c=>c.localName==t);
const att=(n,a)=>n?[...n.attributes].find(x=>x.localName==a)?.value:undefined;
const rels=async(z,n)=>new Map(all(await xml(z,n),'Relationship').map(r=>[r.getAttribute('Id'),r.getAttribute('Target')]));
const simple=()=>aside('Vista simplificada: muestra el contenido, pero no el diseño exacto. Para verlo tal cual, usa «Editar en Google».');
async function docxView(z){
  const d=await xml(z,'word/document.xml'),r=await rels(z,'word/_rels/document.xml.rels'),p=paper(simple());if(!d)throw Error('falta el contenido');
  const on=(pr,t)=>{const n=kid(pr,t);return n&&!['0','false'].includes(att(n,'val'))};
  const para=async w=>{
    const pr=kid(w,'pPr'),st=att(kid(pr,'pStyle'),'val')||'',h=st.match(/^(?:heading|t.?tulo|ttulo)\s?(\d)/i),e=el(h?'h'+Math.min(6,+h[1]):/^(title|ttulo|puesto)$/i.test(st)?'h1':'p');if(kid(pr,'numPr'))e.append('• ');
    const al=att(kid(pr,'jc'),'val');if(['center','right'].includes(al))e.style.textAlign=al;
    for(const run of all(w,'r')){
      const rp=kid(run,'rPr');let box=e;if(on(rp,'b')){const b=el('strong');box.append(b);box=b}if(on(rp,'i')){const b=el('em');box.append(b);box=b}
      for(const c of run.children){
        if(c.localName=='t')box.append(c.textContent);else if(c.localName=='tab')box.append('\t');else if(c.localName=='br')box.append(el('br'));
        else if(c.localName=='drawing'){const t=r.get(att(all(c,'blip')[0],'embed')),m=t&&z.get('word/'+t);if(m&&/\.(png|jpe?g|gif|webp|bmp)$/i.test(t))box.append(el('img',{alt:'',src:urlOf(await m.blob())}))}
      }
    }
    return e;
  };
  const block=async(n,out)=>{for(const c of n.children){
    if(c.localName=='p')out.append(await para(c));else if(c.localName=='sdt')await block(kid(c,'sdtContent')||c,out);
    else if(c.localName=='tbl'){const t=el('table');for(const row of [...c.children].filter(x=>x.localName=='tr')){const tr=el('tr');for(const cell of [...row.children].filter(x=>x.localName=='tc')){const td=el('td');await block(cell,td);const s=+att(kid(kid(cell,'tcPr'),'gridSpan'),'val');if(s>1)td.colSpan=s;tr.append(td)}t.append(tr)}out.append(t)}
  }};
  await block(all(d,'body')[0],p);return p;
}
async function xlsxView(z){
  const wb=await xml(z,'xl/workbook.xml'),r=await rels(z,'xl/_rels/workbook.xml.rels'),st=await xml(z,'xl/styles.xml');if(!wb)throw Error('falta el contenido');
  const strings=all(await xml(z,'xl/sharedStrings.xml'),'si').map(s=>all(s,'t').filter(t=>t.parentNode.localName!='rPh').map(t=>t.textContent).join(''));
  const own=new Map(all(st,'numFmt').map(n=>[n.getAttribute('numFmtId'),n.getAttribute('formatCode')||''])),fmt=[...(all(st,'cellXfs')[0]?.children||[])].map(x=>{const i=x.getAttribute('numFmtId'),c=(own.get(i)||'').replace(/"[^"]*"|\[[^\]]*\]/g,'');return +i>=14&&+i<=22||/[dyh]/i.test(c)?'d':/^(9|10)$/.test(i)||/%/.test(c)?'%':''});
  const from1904=/^(1|true)$/.test(all(wb,'workbookPr')[0]?.getAttribute('date1904')||'')?1462:0,sheets=all(wb,'sheet'),p=paper(simple()),tabs=el('div'),box=el('div');p.classList.add('w');tabs.style.cssText='display:flex;gap:6px;flex-wrap:wrap';p.append(tabs,box);
  const cell=c=>{
    const t=c.getAttribute('t'),v=kid(c,'v')?.textContent;if(t=='s')return strings[+v]??'';if(t=='inlineStr')return all(c,'t').map(x=>x.textContent).join('');if(v==null)return'';if(t=='b')return v=='1'?'VERDADERO':'FALSO';if(t=='str'||t=='e')return v;
    const n=+v,k=fmt[+c.getAttribute('s')||0];if(k=='d'){const d=new Date(Math.round((n+from1904-25569)*864e5));return n<1?d.toISOString().slice(11,16):d.toLocaleString('es',{timeZone:'UTC',dateStyle:'short',...(n%1?{timeStyle:'short'}:{})})}
    return k=='%'?(n*100).toLocaleString('es',{maximumFractionDigits:2})+' %':n.toLocaleString('es',{maximumFractionDigits:6,useGrouping:false});
  };
  const open=async i=>{
    const t=r.get(att(sheets[i],'id'))||'',d=await xml(z,t.startsWith('/')?t.slice(1):'xl/'+t),rows=[];[...tabs.children].forEach((b,j)=>b.classList.toggle('pri',i==j));
    let cut=false;for(const row of all(d,'row')){
      const n=(+row.getAttribute('r')||rows.length+1)-1;if(n>=1000){cut=true;break}while(rows.length<n)rows.push([]);const l=[];
      [...row.children].forEach((c,j)=>{const ref=(c.getAttribute('r')||'').match(/^[A-Z]+/);let x=ref?[...ref[0]].reduce((s,a)=>s*26+a.charCodeAt(0)-64,0)-1:j;if(x<100)l[x]=cell(c);else cut=true});rows[n]=Array.from(l,v=>v??'');
    }
    const w=Math.max(0,...rows.map(x=>x.length));rows.forEach(x=>{while(x.length<w)x.push('')});
    box.replaceChildren(rows.length?table(rows,false):el('p',{textContent:'Hoja vacía.'}),cut?aside('La hoja es muy grande: se muestran 1000 filas y 100 columnas como máximo.'):'');
  };
  tabs.append(...sheets.map((s,i)=>el('button',{textContent:s.getAttribute('name'),onclick:guard(()=>open(i))})));await open(0);return p;
}
async function pptxView(z,f){
  const n=[...z.keys()].map(k=>+k.match(/^ppt\/slides\/slide(\d+)\.xml$/)?.[1]).filter(Boolean).sort((a,b)=>a-b),p=paper(simple());
  const d=await xml(z,'ppt/presentation.xml'),r=await rels(z,'ppt/_rels/presentation.xml.rels'),order=all(d,'sldId').map(s=>+r.get([...s.attributes].find(a=>a.localName=='id'&&a.namespaceURI)?.value)?.match(/slide(\d+)\.xml/)?.[1]).filter(i=>n.includes(i));
  if(f.thumbnailLink)p.append(el('img',{src:thumb(f,1000),referrerPolicy:'no-referrer',alt:'Primera diapositiva'}));
  let i=0;for(const k of order.length?order:n){
    const s=await xml(z,`ppt/slides/slide${k}.xml`),rr=await rels(z,`ppt/slides/_rels/slide${k}.xml.rels`),b=el('section',{className:'slide'},el('small',{textContent:'Diapositiva '+ ++i}));
    for(const sh of all(s,'sp')){const title=/title/i.test(att(all(sh,'ph')[0],'type')||'');for(const t of all(sh,'p')){const x=all(t,'t').map(y=>y.textContent).join('');if(x.trim())b.append(el(title?'h3':'p',{textContent:x}))}}
    for(const q of all(s,'pic')){const t=rr.get(att(all(q,'blip')[0],'embed'))?.replace('../','ppt/'),m=t&&z.get(t);if(m&&/\.(png|jpe?g|gif|webp)$/i.test(t))b.append(el('img',{alt:'',src:urlOf(await m.blob())}))}
    p.append(b);
  }
  return p;
}

/* Nombres válidos en Windows y Android */
function clean(n){
  n=n.replace(/[<>:"\/\\|?*\u0000-\u001f]/g,'_').replace(/[. ]+$/,'')||'_';
  return/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(n)?'_'+n:n;
}
/* Convierte carpetas marcadas en la lista de archivos que contienen, con su ruta */
async function expand(files){
  const out=new Map();
  for(const f of files){
    if(!isDir(f)){out.set(f.id,{f,name:f.name,dirs:[]});continue}
    const base=await locate(f);
    for(const x of await under([...base,{id:f.id,name:f.name}]))
      if(!isDir(x)&&!out.has(x.id))out.set(x.id,{f:x,name:x.name,dirs:x.trail.slice(base.length).map(t=>t.name)});
  }
  return[...out.values()];
}
const exportable=x=>{const m=x.f.mimeType==LINK?x.f.shortcutDetails?.targetMimeType||FOLDER:x.f.mimeType;return!m.startsWith(GA)||!!EXPORT[m.slice(GA.length)]};
function copyOut(files){
  if(!window.showDirectoryPicker){
    if(files.some(isDir))throw Error('este navegador no permite copiar carpetas enteras; marca archivos sueltos');
    return run('Descargando',files,async f=>{const x=await download(f);saveBlob(x.blob,x.name)}).then(r=>report(r,count(r.ok.length,'archivo descargado','archivos descargados')));
  }
  dialog('Copiar a este dispositivo',[
    para('Las carpetas se copian tal cual, sin ZIP. Si repites la copia en el mismo sitio, solo se traen los archivos nuevos o cambiados.'),
    para('Ojo: un archivo del mismo nombre que ya esté ahí se sustituye si es más antiguo que el de Drive. No se borra nada más.'),
    btn('Elegir dónde copiarlo',async()=>{
      const root=await showDirectoryPicker({mode:'readwrite',id:'copia'});
      say('Preparando la copia…');const all=await expand(files);say();
      const list=all.filter(exportable).sort((a,b)=>a.f.id<b.f.id?-1:1),used=new Set();
      for(const x of list){
        x.dirs=x.dirs.map(clean);x.src=source(target(x.f));
        const n=clean(x.src.name),dot=n.lastIndexOf('.'),base=dot>0?n.slice(0,dot):n,ext=dot>0?n.slice(dot):'';
        let k=1;x.out=n;const key=()=>[...x.dirs,x.out].join('/').toLowerCase();
        while(used.has(key()))x.out=`${base} (${++k})${ext}`;
        used.add(key());
      }
      const r=await run('Copiando',list,async x=>{
        let d=root;for(const p of x.dirs)d=await d.getDirectoryHandle(p,{create:true});
        let old=null;try{old=await(await d.getFileHandle(x.out)).getFile()}catch(e){if(e.name!='NotFoundError')throw e}
        if(old&&old.lastModified>=Date.parse(x.f.modifiedTime)&&(old.size||x.f.size==='0'))return'igual';
        const res=await api(x.src.url);
        try{await res.body.pipeTo(await(await d.getFileHandle(x.out,{create:true})).createWritable())}
        catch(e){if(!old)await d.removeEntry(x.out).catch(()=>{});throw e}
        return'copiado';
      },3);
      const same=r.ok.filter(o=>o[1]=='igual').length,skip=all.length-list.length;
      report(r,count(r.ok.length-same,'archivo copiado','archivos copiados')+(same?`, ${same} ya al día`:'')+(skip?`, ${skip} que solo se abren en Drive`:''));
    })
  ]);
}

/* ---------- Guardados sin conexión ---------- */
function store(access,fn){
  return new Promise((ok,ko)=>{
    const o=indexedDB.open('carpeta',1);
    o.onupgradeneeded=()=>o.result.createObjectStore('f',{keyPath:'id'});
    o.onerror=()=>ko(o.error);
    o.onsuccess=()=>{const db=o.result,t=db.transaction('f',access),r=fn(t.objectStore('f'));t.oncomplete=()=>{db.close();ok(r.result)};t.onerror=t.onabort=()=>{db.close();ko(t.error)}};
  });
}
async function keep(files){
  navigator.storage?.persist?.();
  say('Preparando…');const all=await expand(files);say();const list=all.filter(exportable);
  const r=await run('Guardando sin conexión',list,async({f})=>{const x=await download(f);await store('readwrite',s=>s.put(x))},2);
  clearSel();report(r,count(r.ok.length,'archivo disponible','archivos disponibles')+' sin conexión'+(PC?'':'. Se abren solos al entrar sin internet'));
}
async function saved(){
  const q=$('q').value,n=begin('saved',saved);crumbs('Guardados sin conexión');loading();
  const all=(await store('readonly',s=>s.getAll())).filter(x=>!(x.path||'').split(/[\/›]/).some(isSecret));if(n!=seq)return;
  paint(all.filter(x=>fold(x.name).includes(fold(q.trim()))),{
    empty:all.length?'Ningún guardado coincide.':'Aún no hay nada. Marca archivos o carpetas y pulsa «Sin conexión».',
    open:x=>view(x),
    buttons:all.length?[el('button',{textContent:'Actualizar los que hayan cambiado',onclick:guard(()=>refreshSaved(all))})]:[]
  });
}
async function forget(l){
  await store('readwrite',s=>{let r;l.forEach(x=>{r=s.delete(x.id)});return r});await saved();
  toast(count(l.length,'archivo quitado','archivos quitados')+' de este dispositivo. En Drive siguen igual.',async()=>{await store('readwrite',s=>{let r;l.forEach(({id,name,mimeType,path,modifiedTime,size,blob})=>{r=s.put({id,name,mimeType,path,modifiedTime,size,blob})});return r});await saved()});
}
async function refreshSaved(all){
  const r=await run('Actualizando guardados',all,async x=>{
    const f=await(await api(`${API}/${x.id}?fields=${FIELDS},trashed&supportsAllDrives=true`)).json();
    if(f.trashed)return'papelera';
    if(f.modifiedTime==x.modifiedTime)return'igual';
    const y=await download(f);y.path=x.path;await store('readwrite',s=>s.put(y));return'nuevo';
  },2);
  if(mode=='saved')await saved();
  const c=v=>r.ok.filter(o=>o[1]==v).length;
  report(r,count(c('nuevo'),'archivo actualizado','archivos actualizados')+`, ${c('igual')} ya al día`+(c('papelera')?`, ${c('papelera')} en la papelera de Drive (se conserva tu copia)`:''));
}

/* ---------- Cambios en Drive ---------- */
async function trash(l){
  const groups=new Map();
  for(const f of shown)if(f.group)groups.set(f.group,(groups.get(f.group)??true)&&l.includes(f));
  const whole=[...groups.values()].filter(Boolean).length;
  let text=l.length==1?`«${l[0].name}» irá a la papelera de Google Drive.`:`${l.length} elementos irán a la papelera de Google Drive.`;
  if(l.some(isDir))text+=' Las carpetas van con todo su contenido.';
  if(whole)text+=` ATENCIÓN: en ${count(whole,'grupo','grupos')} has marcado todas las copias y no quedaría ninguna.`;
  if(!await ask('Enviar a la papelera',text+' Podrás restaurarlos desde la Papelera durante 30 días.',[['Enviar a la papelera',true]]))return;
  const r=await run('Enviando a la papelera',l,f=>patch(f.id,{},{trashed:true}));
  await reload();report(r,count(r.ok.length,'elemento','elementos')+' a la papelera',undoWith('Recuperando',r.ok,f=>patch(f.id,{},{trashed:false})));return r.ok.length>0;
}
function rename(l){
  const apply=async pairs=>{
    const names=new Map(pairs.map(p=>[p[0].id,p[1]])),r=await run('Renombrando',pairs.map(p=>p[0]),f=>patch(f.id,{},{name:names.get(f.id)}));
    await reload();report(r,count(r.ok.length,'nombre cambiado','nombres cambiados'),undoWith('Recuperando nombres',r.ok,f=>patch(f.id,{},{name:f.name})));
  };
  if(l.length==1){
    const i=el('input',{value:l[0].name,ariaLabel:'Nuevo nombre'}),go=btn('Renombrar',async()=>{const n=i.value.trim();if(n&&n!=l[0].name)await apply([[l[0],n]])});
    i.onkeydown=e=>{if(e.key=='Enter'){e.preventDefault();go.click()}};
    dialog('Renombrar',[i,go]);i.focus();const dot=l[0].name.lastIndexOf('.');i.setSelectionRange(0,dot>0&&!isDir(l[0])?dot:i.value.length);return;
  }
  const inp=ph=>el('input',{placeholder:ph,ariaLabel:ph}),a=inp('Texto que buscar'),b=inp('Cambiarlo por'),c=inp('Añadir delante'),whole=inp('O nombre nuevo para todos (se numeran solos)'),num=el('input',{type:'checkbox'}),out=el('pre');
  const pairs=()=>l.map((f,i)=>{
    const dot=isDir(f)?-1:f.name.lastIndexOf('.'),ext=dot>0?f.name.slice(dot):'';let n=dot>0?f.name.slice(0,dot):f.name;
    if(whole.value.trim())n=whole.value.trim();else if(a.value)n=n.replaceAll(a.value,()=>b.value);
    n=c.value+n;if(num.checked||whole.value.trim())n+=' '+String(i+1).padStart(Math.max(2,String(l.length).length),'0');
    return[f,(n.trim()||f.name.slice(0,dot>0?dot:undefined))+ext];
  }).filter(p=>p[1]!=p[0].name);
  const draw=()=>{const p=pairs();out.textContent=p.length?p.slice(0,50).map(x=>x[0].name+'  →  '+x[1]).join('\n')+(p.length>50?'\n…':''):'Aquí verás cómo quedan los nombres antes de cambiarlos.'};
  [a,b,c,whole].forEach(i=>{i.oninput=draw});num.onchange=draw;draw();
  dialog('Renombrar '+l.length+' elementos',[a,b,c,whole,el('label',{className:'c'},num,'Numerar al final'),out,btn('Cambiar nombres',async()=>{const p=pairs();if(p.length)await apply(p)})]);
}


/* ---------- Mover, copiar y crear ---------- */
async function moveTo(l,to,name){
  const go=l.filter(f=>f.parents?.[0]!=to&&f.id!=to);if(!go.length)throw Error('ya está en esa carpeta');
  const r=await run('Moviendo',go,f=>patch(f.id,{addParents:to,removeParents:(f.parents||[]).join(',')},{}));
  await reload();report(r,count(r.ok.length,'elemento movido','elementos movidos')+(name?' a «'+name+'»':''),undoWith('Devolviendo',r.ok,f=>patch(f.id,{addParents:(f.parents||[]).join(','),removeParents:to},{})));
}
async function move(l){
  const note=lastPaint?.[1].note,all=await everything();if(shown.length)say(note);const ids=new Set(l.map(f=>f.id));
  const dirs=[{id:root.id,p:root.name},...all.filter(x=>isDir(x)&&!ids.has(x.id)&&!x.trail.some(t=>ids.has(t.id))).map(x=>({id:x.id,p:pathOf(x)+x.name})).sort((a,b)=>a.p.localeCompare(b.p,'es',{numeric:true}))];
  const s=el('select',{size:10,ariaLabel:'Carpeta de destino'}),q=el('input',{type:'search',placeholder:'Filtrar carpetas'});
  const fill=()=>{s.replaceChildren(...dirs.filter(d=>fold(d.p).includes(fold(q.value))).slice(0,500).map(d=>new Option(d.p,d.id)));s.selectedIndex=0};
  q.oninput=fill;fill();
  dialog(l.length==1?'Mover «'+l[0].name+'»':'Mover '+l.length+' elementos',[q,s,btn('Mover aquí',async()=>{if(!s.value)throw Error('elige una carpeta');await moveTo(l,s.value,dirs.find(d=>d.id==s.value).p)})]);
}
function take(cut,l=chosen()){
  if(mode=='saved'||mode=='trash')throw Error('aquí no se puede copiar ni cortar');
  if(!cut&&l.some(isDir))throw Error('Google no permite copiar carpetas; marca solo archivos');
  clip={cut,l};if(cut)repaint();toast(count(l.length,'elemento','elementos')+(cut?' para mover':' para copiar')+'. Ve a la carpeta de destino y pulsa Ctrl+V.');
}
async function paste(){
  if(!clip)return;if(mode!='folder')throw Error('abre antes la carpeta de destino');
  const{cut,l}=clip,to=here();if(cut){clip=null;return moveTo(l,to.id,to.name)}
  const r=await run('Copiando',l,async f=>(await send(`${API}/${f.id}/copy?supportsAllDrives=true&fields=id,name`,'POST',{name:f.parents?.[0]==to.id?'Copia de '+f.name:f.name,parents:[to.id]})).json());
  await reload();report(r,count(r.ok.length,'copia creada','copias creadas'),async()=>{const u=await run('Deshaciendo',r.ok.map(o=>o[1]),f=>patch(f.id,{},{trashed:true}));await reload();report(u,'Copias enviadas a la papelera')});
}
async function star(l,on){
  const r=await run(on?'Destacando':'Quitando',l,f=>patch(f.id,{},{starred:on}));await reload();
  report(r,on?'Destacado':'Quitado de destacados',undoWith('Deshaciendo',r.ok,f=>patch(f.id,{},{starred:!on})));
}
function naming(title,value,label,fn){
  online();const i=el('input',{value,ariaLabel:'Nombre'}),b=btn(label,async()=>{const n=i.value.trim();if(n)await fn(n)});b.className='pri';
  i.onkeydown=e=>{if(e.key=='Enter'){e.preventDefault();b.click()}};dialog(title,[i,b]);i.focus();const d=value.lastIndexOf('.');i.setSelectionRange(0,d>0?d:value.length);
}
const newFolder=()=>naming('Nueva carpeta en «'+(here()?.name||'')+'»','Carpeta nueva','Crear',async n=>{if(isSecret(n))throw Error('las carpetas que empiezan por «backup» no se ven en la app; elige otro nombre');await mkdir(n,here().id);tree=null;await show()});
const newText=()=>naming('Nuevo archivo de texto','Notas.txt','Crear y escribir',async n=>{
  if(!extOf(n))n+='.txt';const f=await sendFile(new File([''],n,{type:'text/plain',lastModified:Date.now()}),here().id,null,()=>{});tree=null;await show();
  const x=shown.find(s=>s.id==f.id);if(x)await view(x,true);
});
const newGoogle=(g,t)=>naming(t,'Sin título','Crear',async n=>{
  const f=await(await send(API+'?supportsAllDrives=true&fields=id,webViewLink','POST',{name:n,mimeType:GA+g,parents:[here().id]})).json();tree=null;await show();
  dialog('Creado: '+n,[el('a',{className:'b',href:withAcct(f.webViewLink),target:'_blank',rel:'noopener',textContent:'Abrir para escribir',onclick:()=>$('dlg').close()})]);
});
function color(f){
  const box=el('div',{className:'dots'},...['#8f8f8f','#ac725e','#f83a22','#ff7537','#ffad46','#42d692','#16a765','#4986e7','#9fc6e7','#cd74e6'].map(c=>{const b=btn('',async()=>{await patch(f.id,{},{folderColorRgb:c});await reload()});b.style.background=c;b.ariaLabel='Color '+c;if(c==f.folderColorRgb)b.className='on';return b}));
  dialog('Color de «'+f.name+'»',[box]);
}

/* ---------- Acceso y versiones ---------- */
const ROLE={owner:'Propietario',organizer:'Administrador',fileOrganizer:'Gestor',writer:'Puede editar',commenter:'Puede comentar',reader:'Puede ver'};
async function access(f){
  const l=(await(await api(`${API}/${f.id}/permissions?supportsAllDrives=true&pageSize=100&fields=permissions(id,type,role,emailAddress,displayName,domain)`)).json()).permissions||[];
  const who=p=>p.type=='anyone'?'Cualquiera que tenga el enlace':p.displayName||p.emailAddress||p.domain||'Cuenta eliminada';
  dialog('Quién tiene acceso a «'+f.name+'»',[...l.map(p=>el('div',{className:'r'},ic(p.type=='anyone'?'link':'users'),el('span',{},who(p),el('small',{textContent:[ROLE[p.role]||p.role,p.displayName&&p.emailAddress].filter(Boolean).join(' · ')})),p.role=='owner'||f.ownedByMe===false?'':btn('Quitar',async()=>{
    if(!await ask('Quitar acceso',`«${who(p)}» dejará de poder abrir «${f.name}». Para devolvérselo tendrás que compartirlo otra vez desde Google Drive.`,[['Quitar acceso',true]]))return;
    await api(`${API}/${f.id}/permissions/${p.id}?supportsAllDrives=true`,{method:'DELETE'});await reload();toast('Acceso quitado');
  }))),...(f.webViewLink?[driveLink(f)]:[])]);
}
async function versions(f){
  const l=((await(await api(`${API}/${f.id}/revisions?pageSize=200&fields=revisions(id,modifiedTime,size,lastModifyingUser(displayName))`)).json()).revisions||[]).reverse();
  dialog('Versiones de «'+f.name+'»',[...l.map((v,i)=>el('div',{className:'r'},ic('history'),el('span',{},when(v.modifiedTime)+(i?'':' (actual)'),el('small',{textContent:[size(v.size),v.lastModifyingUser?.displayName].filter(Boolean).join(' · ')})),btn('Descargar',async()=>{
    const r=await run('Descargando',[f],async()=>(await api(`${API}/${f.id}/revisions/${v.id}?alt=media`)).blob());if(!r.ok.length)return report(r,'No se ha descargado');
    const d=f.name.lastIndexOf('.'),day=v.modifiedTime.slice(0,16).replace('T',' ').replace(':','.');saveBlob(r.ok[0][1],(d>0?f.name.slice(0,d):f.name)+' ('+day+')'+(d>0?f.name.slice(d):''));
  }))),para('Google guarda las versiones anteriores unos 30 días.')]);
}

/* ---------- Subidas ---------- */
async function sendFile(file,parent,replace,tick){
  const meta={modifiedTime:new Date(file.lastModified).toISOString()};if(!replace)Object.assign(meta,{name:file.name,parents:[parent]});
  const s=await api(`${UP}${replace?'/'+replace:''}?uploadType=resumable&supportsAllDrives=true`,{method:replace?'PATCH':'POST',headers:{'Content-Type':'application/json','X-Upload-Content-Type':file.type||'application/octet-stream'},body:JSON.stringify(meta)});
  const url=s.headers.get('Location');if(!url)throw Error('Google no ha aceptado la subida');
  let pos=0,fails=0,check=false;
  for(;;){
    if(stop)throw Error('cancelado');
    const end=Math.min(pos+CHUNK,file.size),head={};
    if(check)head['Content-Range']=`bytes */${file.size}`;else if(file.size)head['Content-Range']=`bytes ${pos}-${end-1}/${file.size}`;
    let r=null;try{r=await fetch(url,{method:'PUT',headers:head,body:check?undefined:file.slice(pos,end)})}catch(e){}
    if(r?.ok){idxTouch();return r.json().catch(()=>({}))}
    if(r?.status==308){
      const got=r.headers.get('Range');pos=got?+got.split('-')[1]+1:check?0:end;
      check=false;fails=0;tick(pos/file.size);continue;
    }
    if(r&&r.status<500&&r.status!=429)throw Error((await r.json().catch(()=>({}))).error?.message||'error '+r.status);
    if(++fails>6)throw Error('se ha cortado la conexión');
    await sleep(Math.min(2**fails*500,15000));check=file.size>0;
  }
}
async function upload(items,base=here()){
  if(!base)throw Error('pulsa Conectar');
  if(!items.length)return;
  const lists=new Map();let policy;
  const list=id=>{if(!lists.has(id))lists.set(id,children(id,[]));return lists.get(id)};
  const r=await run('Subiendo',items.map(x=>({...x,name:x.file.name})),async x=>{
    let id=base.id;
    for(const name of x.dirs){
      const l=await list(id);let d=l.find(f=>isDir(f)&&f.name==name);
      if(!d){d=await mkdir(name,id);l.push(d);lists.set(d.id,Promise.resolve([]))}
      id=d.id;
    }
    const l=await list(id),old=l.find(f=>f.name==x.name&&!f.mimeType.startsWith(GA));
    if(old&&!policy)policy=await ask('Ya hay archivos con ese nombre',`«${x.name}» ya está en Drive. ¿Qué hago con este y los demás que se repitan?`,[['Sustituir (Drive guarda la versión anterior un tiempo)','replace'],['Conservar los dos','both'],['No subir los repetidos','skip']])||'skip';
    if(old&&policy=='skip')return'saltado';
    const text=$('jobt').textContent;
    await sendFile(x.file,id,old&&policy=='replace'?old.id:null,p=>progress(text+' · '+Math.round(p*100)+' %'));
  });
  await reload();const skip=r.ok.filter(o=>o[1]=='saltado').length;
  report(r,count(r.ok.length-skip,'archivo subido','archivos subidos')+' a «'+base.name+'»'+(skip?`, ${skip} repetidos sin subir`:''));return r;
}
const fromInput=e=>[...e.target.files].map(file=>({file,dirs:(file.webkitRelativePath||'').split('/').slice(0,-1)}));
async function fromDrop(entries,files){
  if(!entries.length)return files.map(file=>({file,dirs:[]}));
  const out=[],go=async(e,dirs)=>{
    if(e.isFile)out.push({file:await new Promise((a,b)=>e.file(a,b)),dirs});
    else{const rd=e.createReader();for(;;){const l=await new Promise((a,b)=>rd.readEntries(a,b));if(!l.length)break;for(const x of l)await go(x,[...dirs,e.name])}}
  };
  for(const e of entries)await go(e,[]);
  return out;
}

/* ---------- Herramientas ---------- */
function space(){
  return virtual('Qué ocupa espacio en «'+here().name+'»',async()=>{
    const all=await under([...stack]),depth=stack.length,sum=new Map();
    for(const f of all)if(f.trail.length>depth){const id=f.trail[depth].id;sum.set(id,(sum.get(id)||0)+(+f.size||0))}
    const l=all.filter(f=>f.trail.length==depth).map(f=>({...f,total:isDir(f)?sum.get(f.id)||0:+f.size||0})),top=Math.max(1,...l.map(f=>f.total));
    l.forEach(f=>{f.share=f.total/top});return l.sort((a,b)=>b.total-a.total);
  },{open:f=>{if(!isDir(f))return openItem(f);stack=[...f.trail,{id:f.id,name:f.name}];return space()}});
}
function duplicates(){
  const mark=new Set();
  return virtual('Archivos repetidos',async()=>{
    mark.clear();const by=new Map();
    for(const f of await everything())if(f.md5Checksum&&+f.size){const k=f.md5Checksum+f.size;by.has(k)?by.get(k).push(f):by.set(k,[f])}
    const g=[...by.values()].filter(l=>l.length>1).sort((a,b)=>b[0].size*(b.length-1)-a[0].size*(a.length-1));
    return g.flatMap((l,i)=>l.sort((a,b)=>(a.createdTime||'').localeCompare(b.createdTime||'')).map((f,j)=>{if(j)mark.add(f.id);return{...f,group:`${i+1}. ${l.length} copias idénticas · sobran ${size(f.size*(l.length-1))}`}}));
  },{mark,markLabel:'Marcar las copias que sobran (deja la más antigua)',empty:'No hay archivos repetidos.'});
}
function empties(){
  const mark=new Set();
  return virtual('Carpetas vacías',async()=>{
    mark.clear();const all=await everything(),full=new Set();
    for(const f of all)if(!isDir(f))f.trail.forEach(t=>full.add(t.id));
    const l=all.filter(f=>isDir(f)&&!full.has(f.id)&&(f.trail.length==1||full.has(f.trail[f.trail.length-1].id)));
    l.forEach(f=>mark.add(f.id));return l;
  },{mark,markLabel:'Marcar todas',empty:'No hay carpetas vacías.'});
}
async function csv(){
  const all=await under([...stack]);if(shown.length)say(lastPaint?.[1].note);
  const cell=v=>{v=String(v??'');if(/^[=+\-@\t]/.test(v))v="'"+v;return'"'+v.replaceAll('"','""')+'"'};
  const rows=[['Ruta','Nombre','Tipo','Bytes','Modificado','Enlace'],...all.map(f=>[pathOf(f),f.name,f.mimeType,f.size,f.modifiedTime,f.webViewLink])];
  saveBlob(new Blob(['\ufeff'+rows.map(r=>r.map(cell).join(';')).join('\r\n')],{type:'text/csv'}),'Lista de '+clean(here().name)+'.csv');
  toast('Lista creada con '+count(all.length,'elemento','elementos'));
}
const month=f=>{const t=f.imageMediaMetadata?.time;return t&&/^\d{4}:\d\d/.test(t)&&t.slice(0,4)>'1900'?t.slice(0,10).replaceAll(':','-'):(f.createdTime||f.modifiedTime||'').slice(0,10)};
const gallery=()=>virtual('Fotos y vídeos por fecha',async()=>(await everything()).filter(f=>['image','video'].includes(look(f))).map(f=>({f,d:month(f)})).sort((a,b)=>b.d.localeCompare(a.d)).map(({f,d})=>({...f,group:new Date(d+'T12:00').toLocaleDateString('es',{month:'long',year:'numeric'})})),{grid:true,empty:'No hay fotos ni vídeos.'});
async function summary(){
  const here_=here(),all=(await under([...stack])).filter(f=>!isDir(f));if(shown.length)say(lastPaint?.[1].note);const by={};
  for(const f of all){const k=LOOK[look(f)][3];by[k]??={n:0,s:0,c:LOOK[look(f)][1]};by[k].n++;by[k].s+=+f.size||0}
  const l=Object.entries(by).sort((a,b)=>b[1].s-a[1].s||b[1].n-a[1].n),top=Math.max(1,...l.map(x=>x[1].s));
  dialog('Resumen de «'+here_.name+'»',[para(count(all.length,'archivo','archivos')+' · '+size(all.reduce((s,f)=>s+(+f.size||0),0))),...l.map(([k,v])=>{const i=el('i');i.style.cssText=`width:${v.s/top*100}%;background:${v.c}`;return el('div',{className:'r'},el('span',{},k,el('small',{textContent:count(v.n,'archivo','archivos')+' · '+size(v.s)}),el('span',{className:'bar'},i)))})]);
}
const old=()=>virtual('Sin tocar desde hace más de 2 años',async()=>{const lim=new Date(Date.now()-2*365.25*864e5).toISOString();return(await everything()).filter(f=>!isDir(f)&&f.modifiedTime<lim).sort(SORT.size).slice(0,1000)},{empty:'No hay archivos tan antiguos.',note:'Hasta 1000, los más grandes primero. La fecha es la de la última modificación, no la última vez que se abrieron.'});
const audit=()=>virtual('Lo que tienes compartido',async()=>{
  const l=(await everything()).filter(f=>f.ownedByMe&&f.shared);
  return[...l.filter(open2all).map(f=>({...f,group:'Cualquiera que tenga el enlace puede abrirlo'})),...l.filter(f=>!open2all(f)).map(f=>({...f,group:'Compartido con personas concretas'}))];
},{empty:'No tienes nada compartido.',note:'Para quitar un acceso, abre las opciones del archivo y elige «Quién tiene acceso».'});
function tidy(){
  online();if(mode!='folder')throw Error('abre antes la carpeta que quieres ordenar');
  const base=here(),files=shown.filter(f=>!isDir(f)&&f.mimeType!=LINK);if(!files.length)throw Error('no hay archivos sueltos en esta carpeta');
  const s=el('select',{ariaLabel:'Cómo ordenar'}),out=el('pre');[['type','Por tipo (Imágenes, PDF, Vídeos…)'],['year','Por año'],['month','Por año y mes']].forEach(o=>s.add(new Option(o[1],o[0])));
  const plan=()=>{const m=new Map();for(const f of files){const k=s.value=='type'?LOOK[look(f)][3]:month(f).slice(0,s.value=='year'?4:7)||'Sin fecha';m.has(k)?m.get(k).push(f):m.set(k,[f])}return[...m].sort((a,b)=>a[0].localeCompare(b[0],'es'))};
  s.onchange=()=>{out.textContent=plan().map(([k,l])=>k+'  ←  '+count(l.length,'archivo','archivos')).join('\n')};s.onchange();
  dialog('Ordenar «'+base.name+'» en carpetas',[para('Mueve los archivos sueltos de esta carpeta a subcarpetas. Las carpetas que ya hay no se tocan y se puede deshacer.'),s,out,btn('Ordenar',async()=>{
    const p=plan(),now=await children(base.id,[]),to=new Map(),dest=new Map();
    for(const[k,l]of p){to.set(k,now.find(f=>isDir(f)&&f.name==k)||await mkdir(k,base.id));l.forEach(f=>dest.set(f.id,to.get(k).id))}
    const r=await run('Ordenando',files,f=>patch(f.id,{addParents:dest.get(f.id),removeParents:base.id},{}));await reload();
    report(r,count(r.ok.length,'archivo ordenado','archivos ordenados')+' en '+count(p.length,'carpeta','carpetas'),undoWith('Devolviendo',r.ok,f=>patch(f.id,{addParents:base.id,removeParents:dest.get(f.id)},{})));
  })]);
}
/* ---------- Backup mensual de EDIFICIO ---------- */
/* Las copias las hace el propio Drive, sin descargar nada, en una carpeta de Mi unidad cuyo nombre empieza por «backup»: por eso no se ve en la app. Hay dos como mucho, una por mes.
   Al cambiar de mes se aprovecha la más antigua: solo se copia lo nuevo o cambiado y se quita lo que ya no está. Cada copia lleva apuntado a qué backup pertenece (bk), de qué archivo sale (src) y qué versión es (sv).
   Si se corta a medias, sigue donde iba la próxima vez que se abra la app, en este aparato o en otro */
const BK='BACKUP_MENSUAL_EDIFICIO',BKF='id,name,mimeType,parents,size,modifiedTime,createdTime,appProperties',BKWAIT=2500;
let bkJob=null,bkNext=0;
const bkMonth=()=>new Date().toLocaleDateString('sv').slice(0,7),bkVer=f=>f.md5Checksum||f.modifiedTime||'1';
const bkRead=q=>rawQuery(q+' and trashed=false',{fields:`nextPageToken,files(${BKF})`});
const bkSend=async(path,method,body,q='')=>(await send(API+path+'?supportsAllDrives=true&fields=id,name'+q,method,body)).json();
const bkTrash=id=>bkSend('/'+id,'PATCH',{trashed:true});
const bkName=m=>{const[y,n]=m.split('-');return new Date(+y,n-1,15).toLocaleDateString('es',{month:'long',year:'numeric'})};
const bkOn=()=>{online();if(!base)throw Error('entra con la cuenta de la comunidad, que es donde está EDIFICIO')};
async function bkSets(make){
  const up=base.id,find=async()=>(await bkRead(`'${up}' in parents and mimeType='${FOLDER}' and name='${BK}'`)).filter(f=>f.name==BK).sort((a,b)=>(a.createdTime||'').localeCompare(b.createdTime||''))[0];
  let r=await find();if(!r&&make)r=await bkSend('','POST',{name:BK,mimeType:FOLDER,parents:[up]});if(!r)return{sets:[]};
  return{r,sets:(await bkRead(`'${r.id}' in parents and mimeType='${FOLDER}'`)).filter(f=>f.appProperties?.bkset).map(f=>({...f,p:f.appProperties,month:f.appProperties.month||'',ok:f.appProperties.state=='ok'})).sort((a,b)=>b.month.localeCompare(a.month)||(a.createdTime||'').localeCompare(b.createdTime||''))};
}
/* Lo que hay en un backup. Solo cuenta lo que de verdad cuelga de su carpeta: una copia recuperada o movida a otro sitio no se toca nunca */
async function bkItems(set){
  const l=await bkRead(`appProperties has { key='bk' and value='${set.id}' }`),by=new Map(l.map(f=>[f.id,f])),path=new Map([[set.id,'']]);
  const at=id=>{if(path.has(id))return path.get(id);path.set(id,null);const f=by.get(id),p=f&&isDir(f)?at(f.parents?.[0]):null,r=p==null?null:p+f.name+'/';path.set(id,r);return r};
  return l.filter(f=>{f.at=at(f.parents?.[0]);f.src=f.appProperties?.src;f.sv=f.appProperties?.sv;return f.at!=null&&f.src});
}
async function bkLive(){await everything();await sync();return everything()}
// Si una falla, se espera a que acaben las que están en marcha: así, al reintentar, no se copia nada dos veces
const bkEach=async(l,n,fn)=>{let i=0,bad=null;await Promise.all(Array.from({length:n},async()=>{while(i<l.length&&!bad)try{await fn(l[i++])}catch(e){bad=bad||e}}));if(bad)throw bad};
function bkMake(auto){
  bkOn();if(bkJob)return bkJob.p;
  const job=bkJob={t:'Preparando el backup…',v:null};
  job.p=bkDo(job,auto).finally(()=>{bkJob=null;veilAt=0;Promise.resolve(setVeil()).then(veilFix).catch(()=>{});bkDraw()});bkDraw();return job.p;
}
async function bkDo(job,auto){
  const who=cfg.email,me_=cfg.dev||(cfg.dev=Math.random().toString(36).slice(2,10)),month=bkMonth(),step=(t,v)=>{job.t=t;job.v=v;bkDraw()};saveCfg();
  // Si caduca la sesión, espera callado a que el usuario vuelva a conectar; si cambia de cuenta, se deja
  const awake=async()=>{while(!valid()||!navigator.onLine){if(who!=cfg.email||!root)break;await sleep(3000)}if(who!=cfg.email||!base)throw Error('se ha cambiado de cuenta')};
  const all=await bkLive(),dirs=all.filter(isDir).sort((a,b)=>a.trail.length-b.trail.length),files=all.filter(f=>!isDir(f));
  if(!files.length)throw Error('EDIFICIO no tiene archivos');
  const{r,sets}=await bkSets(true),done=sets.filter(s=>s.ok);let set=sets.find(s=>s.month==month);
  if(auto&&set?.ok){cfg.bkDone=month;saveCfg();return null}
  if(auto&&done[0]&&files.length<+done[0].p.n/2)throw Object.assign(Error(`en EDIFICIO hay ahora ${files.length} archivos y en el último backup había ${done[0].p.n}. Por si se ha borrado algo sin querer, no se ha hecho solo. Míralo en Herramientas, «Recuperar del backup»`),{odd:true});
  if(set&&!set.ok&&set.p.by!=me_&&Date.now()-set.p.beat<18e4)throw Object.assign(Error('lo está haciendo ahora otro aparato'),{other:true});
  const mark=x=>({appProperties:{bkset:'1',month,state:'busy',by:me_,beat:String(Date.now()),...x}}),late='BACKUP_'+month+' (sin terminar)';
  const fresh=!set;
  if(set)await bkSend('/'+set.id,'PATCH',mark());
  else if(sets.length>1){set=sets.filter(s=>!s.ok).pop()||sets[sets.length-1];await bkSend('/'+set.id,'PATCH',{name:late,...mark({clean:'1'})});set.p={...set.p,clean:'1'}}
  else set={...await bkSend('','POST',{name:late,mimeType:FOLDER,parents:[r.id],...mark()}),p:{}};
  // Dos aparatos a la vez: sigue solo uno
  const mine=async()=>{const x=await(await api(`${API}/${set.id}?fields=trashed,appProperties&supportsAllDrives=true`)).json();if(x.trashed||x.appProperties?.by!=me_)throw Object.assign(Error('lo está haciendo ahora otro aparato'),{other:true})};
  await sleep(BKWAIT);await mine();
  if(fresh){const twin=(await bkSets()).sets.find(s=>s.month==month);if(twin&&twin.id!=set.id){if(!sets.some(s=>s.id==set.id))await bkTrash(set.id);throw Object.assign(Error('lo está haciendo ahora otro aparato'),{other:true})}}
  let beat=Date.now();const alive=async()=>{await awake();if(Date.now()-beat>6e4){beat=Date.now();await mine();await bkSend('/'+set.id,'PATCH',{appProperties:{beat:String(beat)}})}};
  const have=await bkItems(set),old=new Map,extra=[];have.forEach(f=>old.has(f.src)?extra.push(f):old.set(f.src,f));
  const same=f=>{const h=old.get(f.id);return h&&(isDir(f)||h.sv==bkVer(f))},need=files.filter(f=>!same(f)),bytes=need.reduce((s,f)=>s+(+f.size||0),0),q=(await about()).storageQuota||{};
  if(q.limit&&q.limit-q.usage<bytes)throw Error(`no cabe en Drive: hacen falta ${size(bytes)} y quedan ${size(Math.max(0,q.limit-q.usage))} libres`);
  const total=dirs.length+files.length,bad=[],to=new Map([[root.id,set.id]]);let n=0;
  const tick=()=>step(`Haciendo el backup: ${++n} de ${total}`,n/total),props=f=>({bk:set.id,src:f.id,sv:bkVer(f)});
  const place=async(f,h)=>{const p=to.get(f.parents[0]);if(h.name!=f.name||h.parents[0]!=p)await bkSend('/'+h.id,'PATCH',{name:f.name},h.parents[0]!=p?`&addParents=${p}&removeParents=${h.parents[0]}`:'')};
  for(let d=1;dirs.some(f=>f.trail.length>=d);d++)await bkEach(dirs.filter(f=>f.trail.length==d),4,async f=>{
    await alive();const h=old.get(f.id);if(h){await place(f,h);to.set(f.id,h.id)}else to.set(f.id,(await bkSend('','POST',{name:f.name,mimeType:FOLDER,parents:[to.get(f.parents[0])],appProperties:props(f)})).id);tick()});
  await bkEach(files,4,async f=>{
    await alive();const h=old.get(f.id),body={name:f.name,parents:[to.get(f.parents[0])],appProperties:props(f)};
    try{
      if(same(f))await place(f,h);
      else{
        if(f.mimeType==LINK)await bkSend('','POST',{...body,mimeType:LINK,shortcutDetails:{targetId:f.shortcutDetails.targetId}});else await bkSend(`/${f.id}/copy`,'POST',{...body,modifiedTime:f.modifiedTime});
        if(h)await bkTrash(h.id);
      }
    }catch(e){if(e.lost||/quota|storage/i.test(e.message))throw e;bad.push([f,e])}
    tick()});
  // Lo que ya no está en EDIFICIO solo se quita al aprovechar el backup de hace dos meses; si se repite el de este mes, se conserva
  if(set.p.clean){const now=new Set(all.map(f=>f.id));extra.push(...have.filter(f=>!now.has(f.src)&&!extra.includes(f)))}
  const gone=new Set(extra.map(f=>f.id));for(const f of extra)if(!gone.has(f.parents[0])){await alive();await bkTrash(f.id)}
  const kept=set.p.clean?0:have.filter(f=>!isDir(f)&&!gone.has(f.id)&&!files.some(x=>x.id==f.src)).length;
  await bkSend('/'+set.id,'PATCH',{name:'BACKUP_'+new Date().toLocaleDateString('sv'),appProperties:{state:'ok',at:new Date().toISOString(),n:String(files.length-bad.length+kept),size:String(files.reduce((s,f)=>s+(+f.size||0),0)),bad:bad.length?String(bad.length):null,by:null,beat:null,clean:null}});
  for(const s of(await bkSets()).sets.slice(2))await bkTrash(s.id);
  cfg.bkDone=month;saveCfg();return{n:files.length,copied:need.length-bad.length,bad};
}
const bkSaid=r=>'Backup de EDIFICIO hecho: '+(r.copied?count(r.copied,'archivo copiado','archivos copiados'):'no había nada nuevo que copiar')+(r.bad.length?`. No se ha podido copiar «${r.bad[0][0].name}»${r.bad.length>1?` ni ${r.bad.length-1} más`:''} (${r.bad[0][1].message})`:'');
/* Una vez al mes, con la app abierta. Si falla, se vuelve a probar al cabo de una hora */
async function bkAuto(){
  if(!root||!base||bkJob||busy||document.hidden||!valid()||!navigator.onLine||cfg.bkDone==bkMonth()||Date.now()<bkNext)return;
  bkNext=Date.now()+36e5;try{const r=await bkMake(true);if(r)toast(bkSaid(r))}catch(e){if(e.lost)bkNext=Date.now()+3e5;if(e.odd||/no cabe/.test(e.message))toast('Backup de EDIFICIO: '+e.message)}
}
setInterval(bkAuto,6e4);
let bkDraw=()=>{};
async function bkDialog(){
  bkOn();const box=el('div'),bar=el('progress',{max:1}),line=el('p'),go_=btn('',async()=>{const p=bkMake();await p.then(r=>toast(bkSaid(r)))},true);go_.className='pri';
  dialog('Recuperar del backup',[para('El backup de EDIFICIO se hace solo una vez al mes, con la app abierta. Se guardan dos: el de este mes y el del mes pasado.'),box,line,bar,go_]);
  let list=null,was=null;const open=()=>box.isConnected&&$('dlg').open;
  const draw=()=>{if(!open())return;const on=!!bkJob;if(was&&!on)load();was=on;
    line.textContent=on?bkJob.t+' Puedes cerrar esta ventana y seguir; no cierres la app.':'';line.hidden=bar.hidden=!on;if(on){if(bkJob.v==null)bar.removeAttribute('value');else bar.value=bkJob.v}
    go_.hidden=on||!list||list.some(s=>s.month==bkMonth()&&s.ok);go_.textContent='Hacer ahora el de este mes';
    box.querySelectorAll('button').forEach(b=>{b.disabled=on})};bkDraw=draw;
  const load=async()=>{
    if(!list)box.replaceChildren(para('Mirando los backups que hay…'));
    try{list=(await bkSets()).sets}catch(e){return box.replaceChildren(para('No se han podido mirar: '+e.message))}if(!open())return;
    box.replaceChildren(...(list.length?list.map(s=>el('div',{className:'r'},ic('history'),el('span',{},bkName(s.month),el('small',{textContent:s.ok?`${when(s.p.at)} · ${count(+s.p.n,'archivo','archivos')} · ${size(s.p.size)}`:'Sin terminar: sigue solo al abrir la app'})),s.ok?btn('Recuperar',()=>bkBack(s)):null)):[para('Todavía no hay ninguno.')]));draw()};
  draw();await load();
}
/* Recuperar: solo vuelve lo que falta en EDIFICIO. Lo que está, aunque haya cambiado, se haya movido o tenga otro nombre, no se toca */
async function bkBack(set){
  bkOn();dialog('Recuperar de '+bkName(set.month),[para('Comparando con lo que hay ahora…')]);
  const[all,have]=await Promise.all([bkLive(),bkItems(set)]),ids=new Map(all.map(f=>[f.id,f])),where=f=>fold(pathOf(f)+f.name),at=new Map(all.map(f=>[where(f),f]));
  const now=f=>ids.get(f.src)||at.get(fold(f.at+f.name)),miss=have.filter(f=>!now(f)).sort((a,b)=>isDir(b)-isDir(a)||(a.at+a.name).localeCompare(b.at+b.name,'es')),moved=have.filter(f=>!isDir(f)&&ids.has(f.src)&&bkVer(ids.get(f.src))!=f.sv).length;
  if(!$('dlg').open)return;const also=moved?para(count(moved,'archivo ha cambiado','archivos han cambiado')+' desde ese backup. Se quedan como están ahora.'):null;
  if(!miss.length)return dialog('Recuperar de '+bkName(set.month),[para('No falta nada: todo lo que hay en ese backup sigue en EDIFICIO.'),also]);
  const on=new Set(miss),nd=miss.filter(isDir).length,nf=miss.length-nd,go_=btn('',()=>bkSure(set,miss.filter(f=>on.has(f)),have,now)),face=()=>{go_.textContent='Recuperar '+count(on.size,'elemento','elementos');go_.disabled=!on.size};go_.className='pri';
  const row=f=>{const c=el('input',{type:'checkbox',checked:true,ariaLabel:f.name});c.onchange=()=>{c.checked?on.add(f):on.delete(f);face()};return el('label',{className:'r'},c,picture(f),el('span',{},f.name,el('small',{textContent:['EDIFICIO',...f.at.split('/').filter(Boolean)].join(' › ')+(isDir(f)?'':' · '+size(f.size))})))};
  face();dialog('Recuperar de '+bkName(set.month),[para('En EDIFICIO '+(miss.length==1?'falta ':'faltan ')+[nf&&count(nf,'archivo','archivos'),nd&&count(nd,'carpeta','carpetas')].filter(Boolean).join(' y ')+'. Quita la marca de lo que no quieras recuperar.'),also,el('div',{className:'pcl'},...miss.map(row)),go_],'Cancelar');
}
/* Aviso antes de tocar EDIFICIO, a petición del usuario: no quitarlo */
async function bkSure(set,l,have,now){
  const yes=await new Promise(ok=>{
    const c=el('input',{type:'checkbox',ariaLabel:'Lo he entendido'}),b=btn('Sí, recuperar',()=>ok(true));b.className='bad';b.disabled=true;c.onchange=()=>{b.disabled=!c.checked};
    dialog('Atención: no se puede deshacer',[el('div',{className:'warn',role:'alert'},el('strong',{textContent:'Esta operación cambia EDIFICIO y se pueden borrar datos o carpetas.'}),el('span',{textContent:'Una vez hecha, no es reversible: no hay botón para volver atrás.'})),
      para((l.length==1?'Se va a recuperar ':'Se van a recuperar ')+count(l.length,'elemento','elementos')+' del backup de '+bkName(set.month)+'. Comprueba antes que es lo que quieres y que nadie está cambiando archivos en EDIFICIO.'),el('label',{className:'r'},c,el('span',{textContent:'Lo he entendido y quiero seguir'})),b],'Cancelar');
    const d=$('dlg'),end=()=>{if(d.open)return;d.removeEventListener('close',end);setTimeout(()=>ok(false))};d.addEventListener('close',end);
  });
  return yes?bkPut(l,have,now):toast('No se ha recuperado nada');
}
async function bkPut(l,have,now){
  const by=new Map(have.map(f=>[f.id,f])),made=new Map();
  const dir=async id=>{const f=by.get(id);if(!f)return root.id;const n=now(f);if(n&&isDir(n))return n.id;if(!made.has(id)){const d=await mkdir(f.name,await dir(f.parents[0]));made.set(id,d.id)}return made.get(id)};
  const r=await run('Recuperando',l,async f=>{
    if(isDir(f))return dir(f.id);const parents=[await dir(f.parents[0])];
    if(f.mimeType==LINK)throw Error('los accesos directos hay que volver a crearlos');
    const c=await bkSend(`/${f.id}/copy`,'POST',{name:f.name,parents,modifiedTime:f.modifiedTime});
    // Deja de ser parte del backup: pasa a ser un archivo más de EDIFICIO
    await patch(c.id,{},{appProperties:{bk:null,src:null,sv:null}});
  });
  await reload();report(r,count(r.ok.length,'elemento recuperado','elementos recuperados')+' en EDIFICIO');
}

const realFiles=async()=>(await everything()).filter(f=>!isDir(f));
// En Android el menú va recortado a lo que se usa; en el PC está completo
const TOOLS=[
  ...(PC?[{i:'pc',t:'Descargas del PC',f:downloads}]:[]),
  {i:'image',t:'Fotos por fecha',f:gallery},{i:'chart',t:'Qué ocupa espacio',f:()=>{online();return space()}},{i:'twins',t:'Archivos repetidos',f:duplicates},...(PC?[{i:'shield',t:'Qué tengo compartido',f:audit}]:[]),{i:'tidy',t:'Ordenar esta carpeta',f:tidy},
  ...(PC?[{i:'table',t:'Resumen por tipos',f:()=>{online();return summary()}},{i:'big',t:'Archivos más grandes',f:()=>virtual('Los más grandes',async()=>(await realFiles()).sort(SORT.size).slice(0,200))}]:[]),{i:'history',t:'Recuperar del backup',f:bkDialog},{i:'clock',t:'Archivos antiguos',f:old},{i:'broom',t:'Carpetas vacías',f:empties},
  {i:'offline',t:'Copiar esta carpeta al '+DEV,f:()=>{online();return copyOut([{...here(),mimeType:FOLDER,trail:stack.slice(0,-1)}])}},{i:'table',t:'Exportar la lista a Excel',f:()=>{online();return csv()}}
];
function tools(){dialog('Herramientas',[el('div',{className:'cmds'},...TOOLS.map(t=>{const b=btn('',t.f);b.className='cmd';b.style.cssText='display:flex;gap:12px;align-items:center';b.append(ic(t.i),t.t);return b}))])}



/* ---------- Búsquedas por temas ---------- */
/* Cada tema: [clave, icono, título, palabras, [[subbúsqueda, palabras], …]] */
const TOPICS=[
  ['construccion','home','Construcción y estructuras','construcción, edificación, obra, arquitecto, aparejador',[['Fachadas y ventanas','fachada, revestimiento, aplacado, galería, ventana, carpintería, balcón, aislamiento, SATE'],['Estructura','estructura, estructural, forjado, pilar, viga, hormigón, cimentación, muro, junta de dilatación'],['Grietas y daños','grieta, fisura, desprendimiento, desperfecto, humedad'],['Informes técnicos','memoria técnica, ITE, IEE, inspección técnica, informe técnico, certificado energético']]],
  ['garajes','folder','Garajes','garaje, garaxe, aparcamiento, parking, sótano',[['Puertas y mandos','portón, puerta de garaje, puerta garaje, mando'],['Ventilación e incendios','ventilación, extractor, monóxido, extintor, incendio, detector, BIE'],['Recarga de coches','recarga, vehículo eléctrico, coche eléctrico, wallbox'],['Plazas y trasteros','plaza de garaje, trastero']]],
  ['cubiertas','up','Cubiertas','cubierta, cuberta, tejado, azotea, terraza, lucernario',[['Goteras y filtraciones','gotera, filtración, impermeabilización, impermeabilizar, tela asfáltica'],['Canalones y bajantes','canalón, bajante, sumidero, pluvial'],['Placas solares','fotovoltaica, fotovoltaico, placa solar, placas solares, panel solar, paneles solares, autoconsumo, inversor, inversores']]],
  ['comunes','users','Zonas comunes y escaleras','zona común, zonas comunes, escalera, escaleira, portal, rellano, pasillo, vestíbulo, local común, locales comunes',[['Ascensores','ascensor, elevador, montacargas'],['Limpieza y conserjería','limpieza, conserje, conserjería'],['Puertas, llaves y buzones','puerta, cerradura, llave, bombín, bombillo, control de acceso, buzón, buzones'],['Pintura y suelos','pintura, pintar, pintada, baldosa, pavimento, azulejo'],['Accesibilidad','accesibilidad, rampa, barandilla, pasamanos, salvaescaleras']]],
  ['agua','offline','Instalaciones de agua','agua, auga, fontanería, fontanero, tubería, cañería, Aqualia',[['Fugas y averías','fuga, escape de agua, inundación, rotura, avería'],['Bombas y depósitos','grupo de presión, bomba, depósito, aljibe'],['Desagües y arquetas','saneamiento, desagüe, arqueta, alcantarillado, atasco, desatasco'],['Calefacción y agua caliente','calefacción, caldera, agua caliente, ACS, gas']]],
  ['electricidad','key','Instalaciones de electricidad','electricidad, eléctrico, eléctrica, luz, electricista',[['Iluminación','bombilla, iluminación, lámpara, luminaria, alumbrado, LED, fluorescente'],['Cuadros y contadores','cuadro eléctrico, contador, diferencial, magnetotérmico, cableado, acometida'],['Suministro y facturas de luz','potencia contratada, suministro eléctrico, distribuidora, comercializadora, factura de luz, UFD, Naturgy, Iberdrola, Endesa'],['Boletines y revisiones','boletín eléctrico, baja tensión, REBT, OCA']]],
  ['teleco','share','Instalación de telecomunicaciones','telecomunicación, telecomunicaciones, ICT, RITI, RITS',[['Antena y televisión','antena, TDT, televisión, parabólica, satélite'],['Fibra e internet','fibra óptica, fibra, internet, router, wifi'],['Porteros automáticos','portero automático, videoportero, telefonillo, interfono'],['Cámaras y alarmas','cámara, videovigilancia, CCTV, alarma']]],
  ['asamblea','clock','Pendientes de llevar a asamblea','pendiente, por aprobar, orden del día, llevar a junta, llevar a asamblea',[['Actas y convocatorias','acta, convocatoria, asamblea, junta general, junta ordinaria, junta extraordinaria']]],
  ['proyectos','chart','Mejoras en curso','mejora, proyecto instalación, proyecto de instalación, proyecto reparación, proyecto de reparación, estado del proyecto, en marcha, en curso, estudio previo, ensayo',[['Presupuestos y ofertas','presupuesto, orzamento, oferta, valoración, propuesta'],['Subvenciones y ayudas','subvención, subvenciones, ayudas, fondos europeos, Next Generation'],['Licencias y permisos','licencia, licenza, permiso, autorización']],{big:true,not:'plano, proyecto edif'}],
  ['planos','doc','Proyecto y planos del edificio','plano, proyecto edif, proyecto del edificio, proyecto básico, proyecto de ejecución',[['Portal 1','portal 1'],['Portal 2','portal 2'],['Portal 3','portal 3'],['Portal 4','portal 4'],['Estructura','estructura, forjado, replanteo, cimentación, pilar, viga'],['Construcción','construcción, constructiva, albañilería, arquitectura, alzado, sección'],['Electricidad y telecomunicaciones','electricidad, eléctrico, telecomunicación, telecomunicaciones, antena'],['Agua y saneamiento','fontanería, saneamiento, agua'],['Garajes y sótanos','garaje, sótano, ventilación, incendio, NBE-CPI'],['Cubierta','cubierta'],['Memorias y mediciones','memoria, geotécnico, pliego, medición, mediciones']],{big:true,within:true}]
].map(([id,i,t,w,s,x])=>({id,i,t,w,...x,sub:s.map(([t,w],n)=>({id:id+n,t,w}))}));
const topics=()=>cfg.topics||TOPICS;
const terms=w=>[...new Set((w||'').split(/[,;\n]/).map(s=>s.trim()).filter(s=>s.length>1))];
const wordsOf=(g,s)=>terms(s?s.w:[g.w,...g.sub.map(x=>x.w)].join(','));
const markKey=id=>'t_'+id;
const markedIn=(f,g,s)=>(s?[s]:[g,...g.sub]).some(x=>f.appProperties?.[markKey(x.id)]);
/* Compara por principio de palabra; las siglas y palabras cortas, enteras (para que ITE no encuentre «item») */
function matcher(list){
  const r=list.map(w=>{const s=fold(w).replace(/[.*+?^${}()|[\]\\]/g,'\\$&').replace(/\s+/g,'[\\s_.-]+');return s.length<=5?s+'(?:e?s)?(?![a-z0-9])':s});
  if(!r.length)return()=>false;const re=new RegExp('(?:^|[^a-z0-9])(?:'+r.join('|')+')');return t=>re.test(fold(t));
}
/* Google busca dentro de los documentos y del texto que se lee en las fotos; necesita la palabra completa */
async function insideTopic(list){
  const w=[...new Set(list.flatMap(x=>/[aeiouáéíóú]$/i.test(x)&&!/\s/.test(x)?[x,x+'s']:[x]))],parts=[];for(let i=0;i<w.length;i+=12)parts.push(w.slice(i,i+12));
  const l=await Promise.all(parts.map(p=>findIds(`(${p.map(x=>`fullText contains '${/\s/.test(x)?'"':''}${x.replace(/[\\'"]/g,'\\$&')}${/\s/.test(x)?'"':''}'`).join(' or ')}) and trashed=false`)));
  return new Set(l.flatMap(s=>[...s]));
}
async function topic(gid,sid){
  online();const g=topics().find(x=>x.id==gid),s=sid&&g?.sub.find(x=>x.id==sid);if(!g||sid&&!s)throw Error('esa búsqueda ya no existe');
  const n=begin('virtual',()=>topic(gid,sid));$('q').value='';crumbs(g.t+(s?' › '+s.t:''));loading();
  askChat(n,wordsOf(g,s).map(w=>matcher([w])));
  const all=await pool(a=>a.k=='planos'&&(g.id=='planos'||[...terms(g.w),...terms(s?.w)].some(w=>/^planos?\b/i.test(w))));if(n!=seq)return;
  // g.big: sin límite de tamaño de carpeta. g.within: solo lo que está en carpetas (o archivos) con las palabras del grupo. g.not: carpetas excluidas
  const own=matcher(terms(g.w)),no=matcher(terms(g.not)),isIn=(f,h)=>h(f.name)||f.trail.slice(1).some(t=>h(t.name)),ok=f=>markedIn(f,g,s)||(!g.within||isIn(f,own))&&!isIn(f,no);
  const list=g.within&&!s?terms(g.w):wordsOf(g,s),hit=matcher(list),out=[],seen_=new Set(),put=(f,group)=>{if(ok(f)&&!seen_.has(f.id)){seen_.add(f.id);out.push({...f,group})}};
  all.filter(f=>markedIn(f,g,s)).forEach(f=>put(f,'Añadidos por ti'));
  all.filter(f=>hit(f.name+' '+(f.description||''))).forEach(f=>put(f,'Por el nombre'));
  // De una carpeta muy grande sale la carpeta, no todo lo que contiene
  const inside_=new Map();all.forEach(f=>f.trail.forEach(t=>inside_.set(t.id,(inside_.get(t.id)||0)+1)));
  all.filter(f=>f.trail.slice(1).some(t=>(g.big||inside_.get(t.id)<=100)&&hit(t.name))).forEach(f=>put(f,'Dentro de carpetas que coinciden'));
  const chip=(t,on,f)=>el('button',{className:on?'pri':'',textContent:t,onclick:guard(f)});
  const words=list.slice(0,14).join(', ')+(list.length>14?'…':'');
  const opt=note=>({keep:true,search:true,words,note,empty:note||'No hay nada que coincida. Puedes cambiar las palabras o añadir archivos a mano desde su menú ⋮.',buttons:[chip('Todo',!s,()=>topic(gid)),...g.sub.map(x=>chip(x.t,x==s,()=>topic(gid,x.id))),chip('+ Crear subbúsqueda',false,()=>editTopic(g)),chip('Cambiar palabras',false,()=>editTopic(g,s||g))]});
  const before=out.length;  paint([...out],opt('Buscando también dentro de los documentos y en el texto de las fotos…'));
  let ids,bad='';try{ids=await insideTopic(list)}catch(e){ids=new Set();bad='No se ha podido buscar dentro de los documentos: '+e.message}
  if(n!=seq)return;
  all.filter(f=>ids.has(f.id)).forEach(f=>put(f,TEXTO));const extra=out.length-before;
  // Si ya se está usando la lista, no se mueve: se ofrece añadir el resto
  if(sel.size||$('scroll').scrollTop>150){say(bad);if(extra>0)$('extra').append(el('button',{className:'pri',textContent:`Mostrar ${extra} más por su contenido`,onclick:()=>paint(out,opt(''))}))}
  else paint(out,opt(bad));
}
/* Crear o cambiar: sin «x» crea una subbúsqueda en g; sin g crea un grupo */
function editTopic(g,x){
  const name=el('input',{value:x?.t||'',placeholder:g||x?'Por ejemplo: Goteras portal 3':'Por ejemplo: Jardín'}),w=el('textarea',{value:x?.w||'',placeholder:'gotera, filtración, humedad',rows:5});w.style.cssText='width:100%;resize:vertical';
  const isSub=x&&g&&x!=g,save=(fn)=>{const l=structuredClone(topics());const r=fn(l);cfg.topics=l;saveCfg();return r};
  dialog(x?'Cambiar «'+x.t+'»':g?'Nueva subbúsqueda en «'+g.t+'»':'Nuevo grupo de búsqueda',[el('label',{},'Nombre',name),el('label',{},'Palabras que tiene que buscar, separadas por comas',w),para('Da igual ponerlas con o sin tildes. Encuentra también los plurales.'),
    Object.assign(btn('Guardar',async()=>{
      const t=name.value.trim(),v=terms(w.value).join(', ');if(!t)throw Error('ponle un nombre');if(!v&&!(x&&!isSub&&g.sub.length))throw Error('escribe al menos una palabra');
      const go_=save(l=>{
        if(!g){const n={id:'g'+Date.now(),i:'search',t,w:v,sub:[]};l.push(n);return[n.id]}
        const G=l.find(y=>y.id==g.id);if(!x){const n={id:'s'+Date.now(),t,w:v};G.sub.push(n);return[g.id,n.id]}
        const X=isSub?G.sub.find(y=>y.id==x.id):G;X.t=t;X.w=v;return[g.id,isSub?x.id:undefined];
      });await topic(...go_);
    }),{className:'pri'}),
    x?btn('Eliminar esta búsqueda',async()=>{
      if(!await ask('Eliminar «'+x.t+'»','Se quita del menú'+(!isSub&&g.sub.length?' con sus subbúsquedas':'')+'. Tus archivos no se tocan.',[['Eliminar',true]]))return;
      const old=cfg.topics;save(l=>{if(isSub){const G=l.find(y=>y.id==g.id);G.sub=G.sub.filter(y=>y.id!=x.id)}else l.splice(l.findIndex(y=>y.id==g.id),1)});
      if(isSub)await topic(g.id);else await go([root]);toast('Búsqueda eliminada',()=>{cfg.topics=old;saveCfg()});
    }):null].filter(Boolean));name.focus();
}
const topicAt=()=>document.querySelector('#menubar [data-menu="Búsquedas"]')?.offsetParent?document.querySelector('#menubar [data-menu="Búsquedas"]'):{x:20,y:70};
/* Búsquedas por carpetas: salen solas de la estructura de Drive, también las carpetas nuevas */
const kids=id=>dirs_.filter(d=>d.trail[d.trail.length-1].id==id);
const keyed=(key,items)=>Object.assign(items,{key});
// Si al abrir el menú hay carpetas nuevas en Drive, se vuelve a pintar con ellas
const live=(key,at,make)=>{freshDirs().then(ch=>{if(ch&&!$('pop').hidden&&$('pop').dataset.k==key){closePop();popup(make(),at)}}).catch(()=>{});return keyed(key,make())};
const dirItem=(d,at)=>kids(d.id).length?{i:'folder',t:d.name,k:'›',f:()=>popup(dirMenu(d.id,at),at)}:{i:'folder',t:d.name,f:()=>folderSearch(d.id)};
const dirMenu=(id,at)=>{const make=()=>{
  const d=dirs_.find(x=>x.id==id);if(!d)return keyed('d'+id,[...topicList(at)]);const p=d.trail[d.trail.length-1];
  return keyed('d'+id,[{i:'left',t:p.id==root.id?'Todas las búsquedas':p.name,f:()=>popup(p.id==root.id?topicMenu(at):dirMenu(p.id,at),at)},'-',{i:'search',t:'Buscar en todo: '+d.name,f:()=>folderSearch(id)},...kids(id).map(x=>dirItem(x,at)),'-',{i:'folder',t:'Abrir la carpeta',f:()=>go([...d.trail,{id,name:d.name}])}])};
  return live('d'+id,at,make)};
const topicList=at=>[...(scoped()&&root?[{i:'folder',t:'Carpetas de '+root.name,x:true},...kids(root.id).map(d=>dirItem(d,at)),'-',{i:'search',t:'Por temas',x:true}]:[]),...topics().map(g=>({i:g.i,t:g.t,k:'›',f:()=>popup(subMenu(g,at),at)})),'-',{i:'plus',t:'Crear un grupo nuevo…',f:()=>editTopic()}];
const topicMenu=(at=topicAt())=>live('topics',at,()=>keyed('topics',topicList(at)));
/* Lo que hay en una carpeta y, además, lo que trata de lo mismo en el resto de EDIFICIO */
async function folderSearch(id){
  online();const n=begin('virtual',()=>folderSearch(id));$('q').value='';crumbs('Carpeta');loading();
  const all=await pool(a=>{const d=dirs_.find(x=>x.id==id);return!!d&&inApart(a,d)},true);if(n!=seq)return;
  const d=all.find(f=>f.id==id);if(!d)return paint([],{keep:true,empty:'Esa carpeta ya no existe en '+root.name+'.'});
  const path=[...d.trail.slice(1).map(t=>t.name),d.name];crumbs(path.join(' › '));
  const list=[...new Set(path.slice(-2).flatMap(spokenWords))].filter(w=>!/^(vari[oa]s|otr[oa]s|general(es)?|carpetas?|\d+)$/.test(w)),own=spokenWords(d.name).some(w=>list.includes(w)),use=own&&list.length<=4&&!/\d/.test(d.name);
  const out=[],seen_=new Set(),put=(f,group)=>{if(!isDir(f)&&!seen_.has(f.id)){seen_.add(f.id);out.push({...f,group})}};
  all.filter(f=>f.trail.some(t=>t.id==id)).forEach(f=>put(f,'En la carpeta «'+d.name+'»'));
  const chip=(t,on,f)=>el('button',{className:on?'pri':'',textContent:t,onclick:guard(f)}),sub=all.filter(f=>isDir(f)&&f.trail[f.trail.length-1].id==id).sort((a,b)=>ESN.compare(a.name,b.name));
  const up_=d.trail.length>1?d.trail[d.trail.length-1]:null;
  const opt=note=>({keep:true,search:true,words:list.join(', '),note:note||(own_()?'':'Esta carpeta todavía está vacía.'+(out.length?' Esto es lo que hay sobre lo mismo en otras carpetas de '+root.name+'.':'')),empty:note||'Todavía no hay nada en esta carpeta ni documentos sobre lo mismo.',buttons:[...(up_?[chip('‹ '+up_.name,false,()=>folderSearch(up_.id))]:[]),chip('Todo '+d.name,true,()=>folderSearch(id)),...sub.map(x=>chip(x.name,false,()=>folderSearch(x.id))),chip('Abrir la carpeta',false,()=>go([...d.trail,{id,name:d.name}]))]});
  const mine=out.length,own_=()=>mine>0;
  askChat(n,list.map(w=>matcher(forms(w))),true);
  if(!use)return paint(out,{...opt(''),nowide:true});
  const hits=list.map(w=>matcher(forms(w)));all.filter(f=>hits.every(h=>h(f.name+' '+(f.description||'')))).forEach(f=>put(f,'En otras carpetas, por el nombre'));
  paint([...out],opt('Buscando también en el resto de '+root.name+'…'));
  let ids=new Set(),bad='';try{ids=await textIds(list)}catch(e){bad='No se ha podido buscar dentro de los documentos: '+e.message}
  if(n!=seq)return;all.filter(f=>ids.has(f.id)).forEach(f=>put(f,TEXTO));paint(out,opt(bad));
}
const textIds=async(list,any=false)=>{
  const part=w=>'('+forms(w).map(x=>`fullText contains '${x.replace(/[\\']/g,'\\$&')}'`).join(' or ')+')';
  return findIds('('+list.map(part).join(any?' or ':' and ')+') and trashed=false');
};
const subMenu=(g,at)=>[{i:'left',t:'Todos los grupos',f:()=>popup(topicMenu(at),at)},'-',{i:'search',t:'Buscar todo: '+g.t,f:()=>topic(g.id)},...g.sub.map(s=>({i:'search',t:s.t,f:()=>topic(g.id,s.id)})),'-',{i:'plus',t:'Crear subbúsqueda…',f:()=>editTopic(g)},{i:'edit',t:'Cambiar este grupo…',f:()=>editTopic(g,g)}];
/* Añadir a mano: la marca se guarda en el propio archivo de Drive, sin tocar su contenido */
function tagTo(l){
  online();const s=el('select',{size:12,ariaLabel:'Búsqueda'}),names=new Map();
  for(const g of topics()){s.add(new Option(g.t,g.id));names.set(g.id,g.t);for(const x of g.sub){s.add(new Option('      '+x.t,x.id));names.set(x.id,x.t)}}s.selectedIndex=0;
  const set=(l,id,on)=>run(on?'Añadiendo':'Quitando',l,f=>patch(f.id,{fields:'id'},{appProperties:{[markKey(id)]:on?'1':null}}));
  const mine=l.length==1?[...names].filter(([id])=>l[0].appProperties?.[markKey(id)]):[];
  dialog('Añadir a una búsqueda',[para(l.length==1?'«'+l[0].name+'» saldrá siempre en la búsqueda que elijas, aunque su nombre no coincida.':count(l.length,'elemento saldrá','elementos saldrán')+' siempre en la búsqueda que elijas.'),s,
    Object.assign(btn('Añadir',async()=>{const id=s.value,r=await set(l,id,true);await reload();report(r,'Añadido a «'+names.get(id)+'»',async()=>{const u=await set(r.ok.map(([f])=>f),id,false);await reload();report(u,'Deshecho')})}),{className:'pri'}),
    ...mine.map(([id,t])=>btn('Quitar de «'+t+'»',async()=>{const r=await set(l,id,false);await reload();report(r,'Quitado de «'+t+'»')}))]);
}
/* ---------- Importes dentro de los documentos ---------- */
/* Lector mínimo de PDF: saca el texto por líneas. No sirve para PDF escaneados (solo llevan la imagen) ni cifrados */
async function pdfLines(buf,maxPages=40){
  const u=new Uint8Array(buf),L=new TextDecoder('latin1'),raw=L.decode(u),objs=new Map(),bin=s=>Uint8Array.from(s,c=>c.charCodeAt(0));
  if(/\/Encrypt\s+\d+\s+\d+\s+R/.test(raw))return null;
  const inflate=async b=>{const rd=new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate')).getReader(),parts=[];let n=0;try{for(;;){const{done,value}=await rd.read();if(done)break;parts.push(value);n+=value.length;if(n>3e7)break}}catch(e){}const o=new Uint8Array(n);let p=0;for(const x of parts){o.set(x.subarray(0,n-p),p);p+=x.length}return o};
  // latin1 de TextDecoder es windows-1252: para los datos binarios se usan los bytes originales
  const str=b=>{let s='';for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode(...b.subarray(i,i+8192));return s};
  const re=/(?:^|[^\d])(\d+)\s+(\d+)\s+obj\b/g;let m;
  while((m=re.exec(raw))){
    const at=m.index+m[0].length,end=raw.indexOf('endobj',at),st=raw.indexOf('stream',at);let dict,data=null,stop=end<0?raw.length:end;
    if(st>0&&st<stop&&/>>\s*$/.test(raw.slice(Math.max(at,st-20),st))){
      dict=raw.slice(at,st);let s=st+6;if(raw[s]=='\r')s++;if(raw[s]=='\n')s++;
      const len=dict.match(/\/Length\s+(\d+)(?!\s+\d+\s+R)/);let e=len?s+ +len[1]:-1;if(e<0||!/^\s*endstream/.test(raw.slice(e,e+14)))e=raw.indexOf('endstream',s);if(e<0)break;
      data=[s,e];const x=raw.indexOf('endobj',e);re.lastIndex=x<0?e:x;
    }else{dict=raw.slice(at,stop);re.lastIndex=stop}
    objs.set(+m[1],{dict,data});
  }
  const body=async o=>{if(!o?.data)return null;const b=u.subarray(...o.data);if(/\/(FlateDecode|Fl)\b/.test(o.dict))return inflate(b);return/\/Filter/.test(o.dict)?null:b};
  for(const o of[...objs.values()])if(/\/Type\s*\/ObjStm/.test(o.dict)){
    const s=str(await body(o)||new Uint8Array),n=+o.dict.match(/\/N\s+(\d+)/)?.[1],f=+o.dict.match(/\/First\s+(\d+)/)?.[1],h=s.slice(0,f).trim().split(/\s+/).map(Number);
    for(let i=0;i<n;i++){const id=h[2*i];if(!objs.has(id)||!objs.get(id).data)objs.set(id,{dict:s.slice(f+h[2*i+1],i+1<n?f+h[2*i+3]:undefined),data:null})}
  }
  // Valor de una clave: diccionario en línea, referencia o matriz
  const val=(d,k)=>{
    const i=d.search(new RegExp('/'+k+'(?![A-Za-z0-9])'));if(i<0)return'';let s=d.slice(i+k.length+1).trimStart();
    const r=s.match(/^(\d+)\s+\d+\s+R/);if(r)return objs.get(+r[1])?.dict||'';
    if(s.startsWith('<<')){let n=0;for(let j=0;j<s.length-1;j++){if(s[j]=='<'&&s[j+1]=='<'){n++;j++}else if(s[j]=='>'&&s[j+1]=='>'){n--;j++;if(!n)return s.slice(0,j+1)}}}
    if(s[0]=='[')return s.slice(0,s.indexOf(']')+1);return s.match(/^\/?[^\s/<>[\]]+/)?.[0]||'';
  };
  const refs=s=>[...s.matchAll(/(\d+)\s+\d+\s+R/g)].map(x=>+x[1]),named=s=>new Map([...s.matchAll(/\/([^\s/<>[\]()]+)\s+(\d+)\s+\d+\s+R/g)].map(x=>[x[1],+x[2]]));
  const wid=(t,h)=>[...t].reduce((s,c)=>s+(c=='M'||c=='W'?.89:/\d/.test(c)?.556:/[A-ZÁÉÍÓÚÑ€%]/.test(c)?.68:c=='m'?.85:c=='w'?.74:/[\s.,:;'|ilI()]/.test(c)?.28:.52),0)*h;
  const uni=h=>{let s='';for(let i=0;i+3<h.length;i+=4)s+=String.fromCharCode(parseInt(h.slice(i,i+4),16));return s};
  const fonts=new Map(),font=async id=>{
    if(fonts.has(id))return fonts.get(id);const o=objs.get(id),f={two:/\/Type0\b/.test(o?.dict||''),map:null};fonts.set(id,f);
    const t=o?.dict.match(/\/ToUnicode\s+(\d+)/),b=t&&await body(objs.get(+t[1]));
    if(b){
      const s=str(b);f.map=new Map();const w=s.match(/begincodespacerange\s*<([0-9A-Fa-f]+)>/);if(w)f.two=w[1].length>2;
      for(const x of s.matchAll(/beginbfchar([\s\S]*?)endbfchar/g))for(const y of x[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f\s]+)>/g))f.map.set(parseInt(y[1],16),uni(y[2].replace(/\s/g,'')));
      for(const x of s.matchAll(/beginbfrange([\s\S]*?)endbfrange/g))for(const y of x[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*(?:<([0-9A-Fa-f]+)>|\[([^\]]*)\])/g)){
        const a=parseInt(y[1],16),z=Math.min(parseInt(y[2],16),a+65535);
        if(y[3]){const t=uni(y[3]),h=t.slice(0,-1),c=t.charCodeAt(t.length-1);for(let i=a;i<=z;i++)f.map.set(i,h+String.fromCharCode(c+i-a))}else[...y[4].matchAll(/<([0-9A-Fa-f]+)>/g)].forEach((q,i)=>f.map.set(a+i,uni(q[1])));
      }
    }
    return f;
  };
  const W=new TextDecoder('windows-1252'),text=(s,f)=>{
    if(!f)return W.decode(bin(s));if(!f.map)return f.two?'':W.decode(bin(s));let o='';
    if(f.two)for(let i=0;i+1<s.length;i+=2)o+=f.map.get(s.charCodeAt(i)<<8|s.charCodeAt(i+1))??'';else for(const c of s)o+=f.map.get(c.charCodeAt(0))??W.decode(bin(c));return o;
  };
  const mul=(a,b)=>[a[0]*b[0]+a[1]*b[2],a[0]*b[1]+a[1]*b[3],a[2]*b[0]+a[3]*b[2],a[2]*b[1]+a[3]*b[3],a[4]*b[0]+a[5]*b[2]+b[4],a[4]*b[1]+a[5]*b[3]+b[5]];
  const TOK=/%[^\r\n]*|\((?:\\[\s\S]|[^\\()]|\((?:\\[\s\S]|[^\\()]|\((?:\\[\s\S]|[^\\()])*\))*\))*\)|<<|>>|<[0-9A-Fa-f\s]*>|\[|\]|\/[^\s/<>[\]()%]*|[^\s/<>[\]()%]+/g;
  const lit=t=>t[0]=='<'?(t.replace(/[<>\s]/g,'').match(/..?/g)||[]).map(h=>String.fromCharCode(parseInt(h.padEnd(2,'0'),16))).join(''):t.slice(1,-1).replace(/\\(\r\n|[0-7]{1,3}|[\s\S])/g,(a,c)=>/^[0-7]/.test(c)?String.fromCharCode(parseInt(c,8)&255):({n:'\n',r:'\r',t:'\t',b:'\b',f:'\f'})[c]??(/[\r\n]/.test(c)?'':c));
  const paintText=async(code,res,out,ctm,depth)=>{
    const F=named(val(res,'Font')),X=named(val(res,'XObject')),st=[];let tm=[1,0,0,1,0,0],lm=tm,lead=0,f=null,fs=10,a=[],arr=null;
    const put=s=>{const t=text(s,f);if(t){const p=mul(tm,ctm);out.push({x:p[4],y:p[5],t,h:Math.abs(fs*(p[3]||p[1]))||8})}const w=t.length*fs*.5;tm=mul([1,0,0,1,w,0],tm)},nl=(x,y)=>{lm=mul([1,0,0,1,x,y],lm);tm=lm};
    for(const[t]of code.matchAll(TOK)){
      const c=t[0];if(c=='%')continue;
      if(c=='('||c=='<'&&t!='<<'){(arr||a).push({s:lit(t)});continue}
      if(c=='['){arr=[];continue}if(c==']'){a.push(arr||[]);arr=null;continue}
      if(/^[-+.\d]/.test(t)){(arr||a).push(parseFloat(t)||0);continue}if(c=='/'||t=='<<'||t=='>>'){(arr||a).push(t);continue}
      if(arr)continue;const n=a.filter(x=>typeof x=='number');
      switch(t){
        case'q':st.push([ctm,f,fs,lead]);break;case'Q':if(st.length)[ctm,f,fs,lead]=st.pop();break;case'cm':if(n.length>5)ctm=mul(n.slice(-6),ctm);break;
        case'BT':tm=lm=[1,0,0,1,0,0];break;case'Tf':{const id=F.get(String(a[a.length-2]).slice(1));f=id?await font(id):null;fs=n[n.length-1]||10;break}
        case'Td':nl(n[0]||0,n[1]||0);break;case'TD':lead=-(n[1]||0);nl(n[0]||0,n[1]||0);break;case'Tm':if(n.length>5)tm=lm=n.slice(-6);break;case'TL':lead=n[0]||0;break;case'T*':nl(0,-lead);break;
        case'Tj':if(a[a.length-1]?.s!=null)put(a[a.length-1].s);break;case"'":case'"':nl(0,-lead);if(a[a.length-1]?.s!=null)put(a[a.length-1].s);break;
        case'TJ':{let s='';for(const x of a[a.length-1]||[])if(x?.s!=null)s+=text(x.s,f);else if(x<-220)s+=' ';if(s){const p=mul(tm,ctm);out.push({x:p[4],y:p[5],t:s,h:Math.abs(fs*(p[3]||p[1]))||8});tm=mul([1,0,0,1,s.length*fs*.5,0],tm)}break}
        case'Do':{const o=objs.get(X.get(String(a[a.length-1]).slice(1)));if(o&&depth<4&&/\/Subtype\s*\/Form/.test(o.dict)){const b=await body(o),mx=(val(o.dict,'Matrix').match(/-?[\d.]+/g)||[]).map(Number);if(b)await paintText(str(b),val(o.dict,'Resources')||res,out,mx.length==6?mul(mx,ctm):ctm,depth+1)}break}
      }
      a=[];
    }
  };
  const pages=[...objs].filter(([,o])=>/\/Type\s*\/Page(?![a-zA-Z])/.test(o.dict)).slice(0,maxPages),lines=[];
  for(const[,o]of pages){
    let res=val(o.dict,'Resources'),d=o.dict;for(let i=0;!res&&i<8;i++){const p=d.match(/\/Parent\s+(\d+)/);if(!p)break;d=objs.get(+p[1])?.dict||'';res=val(d,'Resources')}
    const c=o.dict.match(/\/Contents\s*(\[[^\]]*\]|\d+\s+\d+\s+R)/);if(!c)continue;let ids=refs(c[1]);if(c[1][0]!='['&&!objs.get(ids[0])?.data)ids=refs(objs.get(ids[0])?.dict||'');
    let code='';for(const id of ids){const b=await body(objs.get(id));if(b)code+=str(b)+'\n'}
    const out=[];await paintText(code,res,out,[1,0,0,1,0,0],0);
    out.sort((a,b)=>b.y-a.y);const rows=[];for(const t of out){const r=rows[rows.length-1];if(r&&Math.abs(r.y-t.y)<Math.max(2,Math.min(r.h,t.h)*.4))r.l.push(t);else rows.push({y:t.y,h:t.h,l:[t]})}
    for(const r of rows){r.l.sort((a,b)=>a.x-b.x);let s='',end=null;for(const t of r.l){s+=(end!=null&&t.x-end>t.h*.2?' ':'')+t.t;end=t.x+wid(t.t,t.h)}lines.push(s.replace(/\s+/g,' ').trim())}
  }
  return lines.filter(Boolean);
}
const AMOUNT=/(?<![\d.,\/-])(?:\d{1,3}(?:\.\d{3})+,\d{2}|\d+,\d{2}|\d{1,3}(?:,\d{3})+\.\d{2}|\d+\.\d{2}|(?:\d{1,3}(?:\.\d{3})+|\d+)(?=\s?(?:€|euros?\b|eur\b)))(?![\d%]|[.,\/]\d|\s*%)/gi;
const money=s=>{const c=s.match(/[.,](\d{2})$/);return +(c?s.slice(0,-3).replace(/[.,]/g,'')+'.'+c[1]:s.replace(/[.,]/g,''))};
const euros=n=>n.toLocaleString('es',{style:'currency',currency:'EUR',useGrouping:'always'});
/* Busca el total: primero «total a pagar», «importe total»…; si no, «total»; los subtotales e IVA no cuentan */
function findTotal(lines){
  let best=null;
  lines.forEach((line,i)=>{
    const s=fold(line).replace(/t\s?o\s?t\s?a\s?l/g,'total');if(!/total|a pagar|importe/.test(s)||/ahorro|consumo|remuneracion|superficie|potencia|kwh/.test(s))return;
    const low=/sub-?\s?total|total\s+(de\s+)?(i\.?v\.?a|base|bruto|neto|parcial|capitulo|cap\b|partida|descuento|horas|unidades|retencion|sin iva)|base imponible/.test(s);
    const p=/total\s*(a pagar|factura|fra|presupuesto|oferta|general|con iva|\(?iva incl|importe|euros)|importe\s+(total|a pagar|de la factura|factura)|total \(?€/.test(s)&&!low?3:/\btotal\b/.test(s)&&!low?2:/a pagar/.test(s)?2:low?1:0;if(!p||p<3&&line.split(' ').filter(w=>/^[a-záéíóúñ]{3,}/.test(w)).length>9)return;
    let l=line.match(AMOUNT);for(let j=i+1;!l&&j<=i+2&&j<lines.length;j++)l=lines[j].match(AMOUNT);if(!l)return;
    const n=money(l[l.length-1]);if(!(n>=1&&n<1e8))return;if(!best||p>best.p||p==best.p&&n>best.n)best={p,n,line:line.slice(0,120)};
  });
  return best;
}
function docType(name,lines){
  const has=(s,...r)=>r.some(x=>x.test(s)),n=fold(name).replace(/[_.-]+/g,' '),l=lines.slice(0,40).map(fold),t=l.join(' ');
  const F=/\bfacturas?\b|\bfact\b|\bfra\b|\brecibos?\b/,P=/presupuestos?\b|\bp?pto\b|orzamento|\bofertas?\b/;
  if(has(n,P))return'presupuesto';if(has(n,F))return'factura';
  if(l.some(s=>/^factura\b|factura\s*(n|:)|(n\S{0,3}|numero|fecha)\s*(de\s*)?factura/.test(s)&&!/^total/.test(s)))return'factura';
  return has(t,P)?'presupuesto':has(t,F)?'factura':'otro';
}
/* Texto por líneas de un archivo; null si no se puede leer */
async function docLines(f){
  const t=target(f),g=gtype(t),x=g?{name:t.name+'.'+EXPORT[g][0],blob:await(await api(source(t,true).url)).blob()}:{name:t.name,blob:await(await api(source(t).url)).blob()},e=extOf(x.name),b=x.blob;
  if(e=='pdf'||t.mimeType=='application/pdf')return pdfLines(await b.arrayBuffer());
  if(e=='txt'||e=='csv'||t.mimeType=='text/plain')return decode(await b.arrayBuffer()).split(/\r?\n/);
  if(e=='docx'){const d=await xml(await unzip(b),'word/document.xml'),row=r=>[...r.children].filter(c=>c.localName=='tc').map(c=>all(c,'t').map(t=>t.textContent).join('')).join(' ');
    return all(d,'p').filter(p=>!p.closest('*|tbl')).map(p=>all(p,'t').map(t=>t.textContent).join('')).concat(all(d,'tr').map(row))}
  if(e=='xlsx'){const p=await xlsxView(await unzip(b));
    return[...p.querySelectorAll('tr')].map(r=>[...r.children].map(c=>/^-?\d+(,\d+)?$/.test(c.textContent)?(+c.textContent.replace(',','.')).toLocaleString('es',{minimumFractionDigits:2,maximumFractionDigits:2}):c.textContent).filter(Boolean).join(' '))}
  return null;
}
/* Importes a la vista: se leen en segundo plano y se recuerdan en este navegador hasta que el archivo cambie */
// Solo cuentan los documentos en los que aparece la palabra IVA (también I.V.A.)
const HASIVA=/(^|[^a-z0-9])i\s?\.?\s?v\s?\.?\s?a(?![a-z0-9])/;
const MONEY=new Map(),MK='importes3';let moneyQ=[],moneyRun=0,moneyIds=null;
for(const k of['importes1','importes2'])localStorage.removeItem(k);try{for(const[k,v]of Object.entries(JSON.parse(localStorage[MK]||'{}')))MONEY.set(k,v)}catch(e){}
const moneyOf=f=>{const v=MONEY.get(f.id);return v&&v.m==f.modifiedTime?v:null};
const DOCTYPE={factura:'Factura',presupuesto:'Presupuesto',otro:'Documento'};
function moneyText(f){const v=moneyOf(f);return!v?'':v.n?euros(v.n)+(v.d=='otro'?'':' · '+DOCTYPE[v.d]):v.x&&v.d!='otro'?'Sin IVA: no se suma':v.scan&&v.d!='otro'?'Escaneado: importe no legible':''}
function moneyLine(f){const s=el('small',{className:'amount',textContent:moneyText(f)});s.dataset.amt=f.id;s.classList.toggle('no',!moneyOf(f)?.n);return s}
/* Suma de lo que se ve en la lista; las copias del mismo documento cuentan una vez */
// Fila con los recuadros de WhatsApp y de importes, uno al lado del otro si caben
const boxes_=()=>{let b=$('boxes');if(!b){b=el('div',{id:'boxes'});$('extra').append(b)}return b};
let sumsOpen=false;
function sums(){
  let b=$('sums');if(!lastPaint?.[1].search||$('year').hidden){b?.remove();return}
  const by={},dup=new Set();let copies=0,noIva=0;
  for(const f of shown){const v=moneyOf(f);if(v?.x)noIva++;if(!v?.n)continue;const k=[f.md5Checksum||f.id,fold(f.name)+v.n];if(k.some(x=>dup.has(x))){copies++;continue}k.forEach(x=>dup.add(x));(by[v.d]||=[]).push(v.n)}
  const add=l=>l.reduce((s,n)=>s+Math.round(n*100),0)/100,ks=['factura','presupuesto','otro'].filter(k=>by[k]),left=moneyQ.length+moneyRun;
  money_=Object.fromEntries(ks.map(k=>[k,{n:by[k].length,t:add(by[k])}]));
  if(!ks.length&&!left&&!noIva){b?.remove();return}
  if(!b){b=el('section',{id:'sums',ariaLabel:'Importes de esta lista'});boxes_().append(b)}
  const name={factura:['factura','facturas'],presupuesto:['presupuesto','presupuestos'],otro:['otro documento, sin sumar','otros documentos, sin sumar']},both=['factura','presupuesto'].filter(k=>by[k]);
  b.classList.toggle('open',sumsOpen);
  b.replaceChildren(el('div',{className:'top'},el('strong',{textContent:left?'Importes · quedan '+left+' por leer':'Importes'}),el('button',{className:'more',ariaExpanded:sumsOpen+'',textContent:sumsOpen?'Reducir':'Detalles',onclick:()=>{sumsOpen=!sumsOpen;sums();$('sums')?.querySelector('.more').focus()}})),el('div',{className:'sr'},...ks.map(k=>el('span',{},el('b',{textContent:euros(add(by[k]))}),el('small',{textContent:count(by[k].length,...name[k])}))),...(both.length>1?[el('span',{className:'tt'},el('b',{textContent:euros(add(both.flatMap(k=>by[k])))}),el('small',{textContent:'facturas y presupuestos'}))]:[])),
    el('small',{className:'note',textContent:!sumsOpen?'Leídos automáticamente: compruébalos.'+(noIva?' '+count(noIva,'documento','documentos')+' sin contar.':''):(left?`Leyendo documentos… quedan ${left}. `:'')+'Importes leídos automáticamente: compruébalos antes de usarlos.'+(by.presupuesto?.length>1?' Puede haber varios presupuestos de una misma obra.':'')+(noIva?` ${count(noIva,'documento con importe no se ha contado porque no menciona','documentos con importes no se han contado porque no mencionan')} el IVA.`:'')+(copies?` ${count(copies,'copia repetida no se ha sumado','copias repetidas no se han sumado')}.`:'')}));
}
function saveMoney(){try{localStorage[MK]=JSON.stringify(Object.fromEntries([...MONEY].filter(([,v])=>!v.e)))}catch(e){}}
async function amounts(files){
  const n=seq;if(!navigator.onLine)return;
  if(!moneyIds||Date.now()-moneyIds.t>6e5){const p=findIds("(fullText contains 'total' or fullText contains 'importe' or fullText contains 'factura' or fullText contains 'presupuesto') and trashed=false",5000);moneyIds={t:Date.now(),p};p.catch(()=>{moneyIds=null})}
  const ids=await moneyIds.p;if(n!=seq)return;
  moneyQ=files.filter(f=>ids.has(f.id)&&!isDir(f)&&f.mimeType!=LINK&&!/^(image|video|audio)\//.test(f.mimeType)&&!(+f.size>1e7)&&!moneyOf(f));sums();
  const work=async()=>{
    moneyRun++;
    try{while(moneyQ.length){
      const f=moneyQ.shift();if(moneyOf(f))continue;const v={m:f.modifiedTime,n:0,d:docType(f.name,[])};
      try{const l=await docLines(f);if(l?.length){v.n=findTotal(l)?.n||0;v.d=docType(f.name,l);if(v.n&&!l.some(s=>HASIVA.test(fold(s)))){v.n=0;v.x=1}}else v.scan=1}catch(e){v.e=1}
      MONEY.set(f.id,v);document.querySelectorAll('[data-amt="'+CSS.escape(f.id)+'"]').forEach(s=>{s.textContent=moneyText(f);s.classList.toggle('no',!v.n)});sums();
    }}finally{moneyRun--;saveMoney();sums()}
  };
  for(let i=moneyRun;i<4&&i<moneyQ.length+moneyRun;i++)work();
}

/* ---------- El grupo de WhatsApp en las búsquedas ---------- */
/* Lee los archivos de la carpeta del grupo (PDF, Word, Excel, TXT o el ZIP exportado) y saca los párrafos que tratan de lo que se busca.
   El texto solo se guarda en memoria mientras la app está abierta. */
const chatText=new Map(),CHATMAX=2e7;
const chatFiles=l=>l.filter(f=>!isDir(f)&&f.trail.length>1&&WHATS.test(fold(f.trail[1].name))).sort(SORT.date);
const MSG=/^\u200e?\[?(\d{1,2})\/(\d{1,2})\/(\d{2,4}),?\s+(\d{1,2}):(\d{2})(?::\d{2})?\s*([ap])?\.?\s?m?\.?\]?\s*(?:-\s*)?(.*)$/i;
function chatParts(lines){
  const l=lines.map(s=>s.replace(/[\u200e\u200f\u202a-\u202e]/g,'').replace(/[\u00a0\u202f]/g,' ').trim()),ms=l.map(s=>s.match(MSG)),got=ms.filter(Boolean),out=[];
  if(got.length>4){
    // Exportación del chat: cada mensaje es un párrafo. El orden de día y mes depende del móvil
    const us=got.some(m=>+m[2]>12)&&!got.some(m=>+m[1]>12);let p=null;
    l.forEach((s,i)=>{const m=ms[i];if(!m){if(p&&s)p.t+=' '+s;return}
      m[7]=m[7].replace(/<[^<>]{3,20} omitid[oa]>\s*(?=\S)/i,'Archivo enviado: ');      const c=m[7].match(/^([^:]{1,60}):\s*(.*)$/);if(!c){p=null;return}
      const[d,mo]=us?[m[2],m[1]]:[m[1],m[2]],h=+m[4]%12+(m[6]?/p/i.test(m[6])?12:0:+m[4]>11?12:0),t=new Date(+m[3]%100+2000,mo-1,+d,h,+m[5]);out.push(p={s:c[1].trim(),t:c[2],d:t.getTime()})});
    return out.filter(p=>p.t&&!/^<?(multimedia|media|imagen|audio|video|sticker|documento)[^.]{0,20}omitid[oa]>?$|^<media omitted>$/i.test(p.t));
  }
  // Documento normal: se juntan las líneas partidas; una línea corta sin punto final es un título
  const max=Math.max(1,...l.map(s=>s.length)),item=s=>/^(\d+[.)]|[•·▪–-])\s/.test(s);let sec='',p='',prev='';
  const end=()=>{if(p)out.push({s:sec,t:p});p=''};
  l.forEach((s,i)=>{
    if(!s)return end();const nx=l.slice(i+1).find(Boolean)||'';
    if(p&&(item(s)||/[.:!?…]$/.test(prev)&&(prev.length<max*.72||/^[A-ZÁÉÍÓÚÑ][^.:]{2,45}:\s/.test(s))))end();
    // Un título (el nombre de otra persona) también cierra el párrafo, aunque la línea anterior llegue al margen
    if(p&&/[.:!?…]$/.test(prev)&&s.length<max*.45&&!/[.:;,!?…]$/.test(s)&&!item(s)&&/^[A-ZÁÉÍÓÚÑ]/.test(s)&&/^[A-ZÁÉÍÓÚÑ¿¡«\d]/.test(nx))end();
    if(!p&&s.length<max*.6&&!/[.:;,!?…]$/.test(s)&&!item(s)&&!/^[a-záéíóúñ]/.test(nx)){sec=s;return}
    p+=(p?' ':'')+s;prev=s;
  });end();return out;
}
async function chatRead(f){
  if(extOf(f.name)!='zip')return chatParts(await docLines(f)||[]);
  const z=[...(await unzip(await(await api(source(target(f)).url)).blob())).values()].filter(x=>/\.txt$/i.test(x.name)&&x.size<CHATMAX),out=[];
  for(const x of z)out.push(...chatParts(decode(await(await x.blob()).arrayBuffer()).split(/\r?\n/)));return out;
}
const chatLoad=f=>{const c=chatText.get(f.id);if(c&&c.m==f.modifiedTime)return c.p;const p=chatRead(f);chatText.set(f.id,{m:f.modifiedTime,p});p.catch(()=>chatText.delete(f.id));return p};
const canChat=f=>+(f.size||0)<CHATMAX&&(gtype(target(f))?/document|spreadsheet/.test(target(f).mimeType):/^(pdf|txt|csv|docx|xlsx|zip)$/.test(extOf(f.name)));
/* Junta cada comentario encontrado con los que forman la misma conversación: preguntas y respuestas cercanas en el tiempo o, si el documento no trae fechas, los que hablan de la misma empresa o asunto.
   Devuelve la lista por conversaciones; «c» dice a cuál pertenece cada uno y «x» marca los que se han añadido por estar relacionados */
const MIN_=6e4,ASK=/[?¿]/,EMPTY_=/^(ok\w*|vale|gracias|muchas gracias|buen[oa]s( d[ií]as| tardes| noches)?|hola|un saludo|perfecto|genial|estupendo)?[^\p{L}\d]*$/iu,KEYS_=/\b(password|contraseña|clave|usuario)\b/i;
function chatThreads(hits,load){
  const out=[],by=new Map();hits.forEach(p=>by.set(p.f,[...(by.get(p.f)||[]),p]));
  for(const[f,own]of by){
    const ps=load.get(f),mark=new Map(own.map(p=>[p.i,p])),words=ps.map(p=>new Set(fold(p.t.replace(/https?:\S+/g,'')).match(/[a-zñ]{5,}/g)||[])),df=new Map();
    words.forEach(s=>s.forEach(w=>df.set(w,(df.get(w)||0)+1)));const people=new Set(ps.flatMap(p=>fold(p.s).match(/[a-zñ]{4,}/g)||[]));
    const rare=w=>!people.has(w)&&df.get(w)<=Math.max(3,ps.length*.012),both=(a,b)=>[...words[a]].filter(w=>words[b].has(w)&&rare(w));
    // Nombres propios (empresas, lugares): en mayúscula sin ir detrás de un punto
    const names=ps.map(p=>new Set([...p.t.matchAll(/[a-záéíóúñ,;(] ([A-ZÁÉÍÓÚÑ][\p{L}]{3,})/gu)].map(m=>fold(m[1]))));
    const up=ps.map((_,i)=>i),top=i=>{while(up[i]!=i)i=up[i]=up[up[i]];return i},join=(a,b)=>{up[top(a)]=top(b)},inn=new Set(mark.keys());
    for(const i of mark.keys()){
      const p=ps[i],add=j=>{inn.add(j);join(i,j)};
      if(!p.d){ps.forEach((q,j)=>{if(j==i||q.d)return;const w=both(i,j);if(w.length>1||w.some(x=>names[i].has(x)||names[j].has(x)))add(j)});continue}
      for(const dir of[-1,1]){
        let last=p,asked=dir>0&&ASK.test(p.t),n=0;
        for(let j=i+dir;ps[j]?.d&&n<40;j+=dir,n++){
          const q=ps[j],gap=Math.abs(q.d-last.d),far=Math.abs(q.d-p.d);if(far>36*60*MIN_||gap>14*60*MIN_)break;
          if(mark.has(j)){if(far<3*60*MIN_)join(i,j);last=q;continue}
          const dull=EMPTY_.test(q.t.trim())||KEYS_.test(q.t)||/^(https?:\S+\s*)+$/.test(q.t),near=n<6&&far<90*MIN_;
          if(dull&&!(asked&&n<1)){last=q;continue}
          const same=q.s==p.s&&n<1&&far<4*MIN_,reply=asked&&q.s!=p.s&&n<5&&(near||n<1),question=dir<0&&ASK.test(q.t)&&q.s!=p.s&&n<4&&near;
          if(same||reply||question||both(i,j).length)add(j);
          last=q;
        }
      }
    }
    const sets=new Map();[...inn].sort((a,b)=>a-b).forEach(i=>{const k=top(i);sets.set(k,[...(sets.get(k)||[]),i])});
    for(const l of sets.values())out.push({l:l.map(i=>mark.get(i)||{...ps[i],f,i,k:0,x:true})});
  }
  out.forEach(t=>{t.k=Math.max(...t.l.map(p=>p.k));t.d=Math.max(...t.l.map(p=>p.d||0));
    // Una conversación muy larga se queda con lo encontrado y lo más próximo
    if(t.l.length>14){const at=t.l.flatMap((p,i)=>p.x?[]:[i]);t.l=t.l.filter((p,i)=>!p.x||at.some(a=>Math.abs(a-i)<3))}});
  const order=new Map([...by.keys()].map((f,i)=>[f,i]));
  return out.sort((a,b)=>order.get(a.l[0].f)-order.get(b.l[0].f)||b.k-a.k||b.d-a.d||a.l[0].i-b.l[0].i).flatMap((t,c)=>t.l.map(p=>({...p,c})));
}
const chatGroups=l=>[...l.reduce((m,p)=>m.set(p.c,[...(m.get(p.c)||[]),p]),new Map()).values()].filter(g=>g.some(p=>!p.x));
/* hits: un comprobador por palabra. all: tienen que estar todas (si no hay ningún párrafo así, valen los que tengan alguna) */
function askChat(n,hits,all=false){
  chat_=null;if(!root||!hits.length)return;const me=chat_={n,l:[],bad:[],busy:true,hits,files:0};
  me.wait=(async()=>{
    const fs=chatFiles(await everything()).filter(canChat);me.files=fs.length;if(!fs.length||chat_!=me)return;chatBox();
    const seen_=new Set(),any=[],read=new Map();
    for(const f of fs){
      let ps;try{ps=await chatLoad(f)}catch(e){me.bad.push(f.name);continue}if(chat_!=me)return;read.set(f,ps);
      const l=ps.map((p,i)=>({...p,f,i,k:hits.filter(h=>h(p.s+' · '+p.t)).length})).filter(p=>p.k&&!seen_.has(fold(p.s+p.t)));l.forEach(p=>seen_.add(fold(p.s+p.t)));
      any.push(...l.sort((a,b)=>b.k-a.k||(b.d||0)-(a.d||0)||a.i-b.i));
    }
    // Del archivo más reciente valen también los párrafos con alguna de las palabras
    const full=p=>p.k==hits.length,some=any.some(full);me.some=all&&!some&&hits.length>1;me.l=all&&some?any.filter(p=>full(p)||p.f==fs[0]&&!any.some(q=>q.f==p.f&&full(q))):any;me.l=chatThreads(me.l,read);
  })().catch(()=>{}).finally(()=>{me.busy=false;if(chat_==me)chatBox()});
}
// Al escribir en el buscador vale el principio de la palabra
const textHits=t=>fold(t).split(/\s+/).filter(w=>w.length>1).map(w=>{const re=new RegExp('(?:^|[^a-z0-9])'+w.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'));return s=>re.test(fold(s))});
const chatYear=p=>p.d?new Date(p.d).getFullYear()+'':yearOf(p.f);
const chatList=()=>{const y=$('year').hidden?'':$('year').value;return chatGroups((chat_?.l||[]).filter(p=>!y||chatYear(p)==y)).flat()};
const cut_=(t,n)=>t.length>n?t.slice(0,n).replace(/\s\S*$/,'')+'…':t;
function chatBox(){
  let b=$('chat');const c=chat_,on=c&&c.files&&lastPaint?.[1].search,l=on?chatList():[];
  if(!on||!c.busy&&!l.length&&!c.bad.length){b?.remove();return}
  if(!b){b=el('section',{id:'chat',ariaLabel:'Lo que dice el grupo de WhatsApp'});boxes_().prepend(b)}
  // Recogido ocupa dos líneas con lo primero que dicen; «Leer» lo abre con su propio desplazamiento
  const groups=chatGroups(l),max=c.open?c.show||4:1,mark=t=>t.split(/([\p{L}\p{N}]+)/u).map(w=>/[\p{L}\p{N}]/u.test(w)&&c.hits.some(h=>h(w))?el('mark',{textContent:w}):w);
  const info=c.busy?'Mirando en el grupo de WhatsApp…':l.length?(c.some?'Ningún párrafo tiene todas las palabras; estos tienen alguna.':''):'';let f=null;
  // Si la palabra buscada está lejos del principio, el extracto empieza cerca de ella
  const near=t=>{for(const m of t.matchAll(/[\p{L}\p{N}]+/gu))if(c.hits.some(h=>h(m[0])))return m.index>110?'…'+t.slice(t.lastIndexOf(' ',m.index-50)+1):t;return t};
  const one=l.find(p=>!p.x);b.classList.toggle('open',!!c.open);
  b.replaceChildren(el('div',{className:'top'},el('strong',{},whatsIcon(),el('span',{textContent:'Grupo de WhatsApp'+(l.length?' · '+count(l.length,'comentario','comentarios'):'')})),l.length?el('span',{className:'acts'},el('button',{className:'more keep',title:'Guardar estos comentarios en un fichero de texto de tu Drive',onclick:guard(chatSave)},ic('doc'),'Guardar'),el('button',{className:'more',ariaExpanded:c.open?'true':'false',textContent:c.open?'Reducir':'Leer',onclick:()=>{c.open=!c.open;c.show=0;chatBox();$('chat').querySelector('.more[aria-expanded]')?.focus()}})):''),
    ...(info&&(c.open||!l.length)?[el('p',{className:'muted',textContent:info})]:[]),
    ...(!c.open&&one?[el('p',{className:'peek'},el('b',{textContent:one.s?one.s+': ':''}),...mark(cut_(near(one.t),320)))]:[]),
    ...(!c.open?[]:groups).slice(0,max).flatMap(g=>g.map((p,i)=>({p,i,g}))).flatMap(({p,i,g})=>{const h=p.f!=f?[el('button',{className:'src',textContent:p.f.name+' · '+when(p.f.modifiedTime),title:'Abrir el documento',onclick:guard(()=>openItem(p.f))})]:[];f=p.f;if(!i&&g.length>1)h.push(el('p',{className:'talk_'},p.d?'Conversación del '+new Date(p.d).toLocaleDateString('es',{day:'numeric',month:'long',year:'numeric'}):'Comentarios relacionados'));
      return[...h,el('p',{className:(g.length>1?'in_':'')+(p.x?' rel_':'')},p.s||p.d?el('b',{},...mark(p.s),p.d?' · '+new Date(p.d).toLocaleDateString('es',{day:'numeric',month:'short',year:'numeric'}):''):'',...mark(cut_(p.t,1500)))]}),
    ...(c.open&&groups.length>max?[el('button',{textContent:'Ver más ('+(groups.length-max)+')',onclick:()=>{c.show=max+5;chatBox()}})]:[]),
    ...(c.bad.length&&(c.open||!l.length)?[el('p',{className:'muted',textContent:'No se ha podido leer: '+c.bad.join(', ')})]:[]));
  if(TTS&&l.length&&!$('talk'))boxes_().before(talkBtn());
}
/* Lo mismo, para leerlo en voz alta: solo lo más reciente, en una frase (si es una pregunta con respuesta, la respuesta), sin teléfonos, claves ni enlaces */
function chatSay(){
  const l=chatList(),g=chatGroups(l);if(!l.length)return[];const c=chat_,said=saidWords();
  const who=s=>{s=s.replace(/\(.*?\)/g,'').trim();return/^(t[uú]|you)$/i.test(s)?'tú':s.replace(/\D/g,'').length>6||!s?'un vecino':s.split(/\s+/)[0]};
  const brief=(r,n)=>{if(r.length<=n)return r;const i=Math.max(...[', ','; ',': '].map(x=>r.lastIndexOf(x,n)));return i>n*.4?r.slice(0,i):cut_(r,n)};
  const t=p=>{
    const s=p.t.replace(/https?:\S+/g,'').replace(/\+?\d[\d ]{8,}\d/g,'un teléfono').replace(/\s*€/g,' euros').replace(/\p{Extended_Pictographic}/gu,'').replace(/^\d+[.)]\s/,'').replace(/\s+/g,' ').trim(),q=s.match(/.+?(?:[.!?…]+(?=\s|$)|$)/g)?.map(x=>x.trim()).filter(Boolean)||[];
    let i=q.findIndex(x=>c.hits.some(h=>h(x)));if(i<0)i=Math.max(0,q.findIndex(x=>ASK.test(x)));let r=q[i]||'';
    // «Extintores: consiguió la oferta…» → «consiguió la oferta…»
    r=r.replace(/^([^:.,]{3,40}):\s*/,(a,b)=>{const k=keyWords(b);return k.length&&k.every(x=>said.has(x))?'':a});
    if(r.length<25&&q[i+1])r+=' '+q[i+1];return brief(r,100).replace(/…$/,'').replace(/[\s(,;:]+$/,'').replace(/([\s,]+(de|del|la|las|el|los|y|e|o|en|a|al|un|una|por|para|con|sin|que|se|es|muy|no|lo))+$/i,'')};
  for(const m of g){
    const ok=m.filter(p=>!KEYS_.test(p.t)&&!/^(Archivo enviado:|<?(documento|imagen|audio|video))/i.test(p.t)&&t(p)),a=ok.filter(p=>!p.x).sort((a,b)=>b.k-a.k)[0]||ok[0];if(!a)continue;
    const r=ASK.test(a.t)&&a.d?ok.slice(ok.indexOf(a)+1).find(p=>p.s!=a.s&&!ASK.test(p.t)):null;
    const p=r||a;return[(who(p.s).replace(/^./,c=>c.toUpperCase())+': '+t(p)).replace(/([^.!?…])$/,'$1.')];
  }
  return[];
}

/* ---------- Guardar comentarios del grupo como fichero de texto ---------- */
/* Qué asuntos corresponden a cada carpeta: [nombre de la carpeta, lo que dice el comentario]. Una carpeta que no esté aquí cuenta por las palabras de su propio nombre */
const SUBJECTS=[
  [/^agua|fontaner|saneamiento/,/(?<![a-z])(agua|gotera|filtraci|fuga|humedad|rejilla|tuberia|inunda|fontaner|desague|bajante|arqueta|murete|grupos? de presion)/],
  [/albanil/,/(?<![a-z])(albanil|hormigon|baldosa|azulejo|grieta|fisura|cemento|ladrillo|tabique|pared)/],
  [/ascensor|elevador/,/(?<![a-z])(ascensor|montacargas|elevador)/],
  [/electric/,/(?<![a-z])(electri|bombilla|luz(?![a-z])|luces|fluorescent|iluminaci|placas? solar|fotovolt|inversor|enchufe|contador)/],
  [/exterior|fachada/,/(?<![a-z])(fachada|cubierta|tejado|soportal|azotea)/],
  [/cubierta/,/(?<![a-z])(cubierta|tejado|azotea)/],[/soportal/,/(?<![a-z])(soportal|portal)/],
  [/interior/,/(?<![a-z])(escalera|pasamanos|rellano|descansillo|barandilla|vestibulo)/],
  [/garaje/,/(?<![a-z])(garaje|aparcamiento|plazas? de garaje)/],
  [/^gas(?![a-z])/,/(?<![a-z])gas(?![a-z])/],
  [/pintura/,/(?<![a-z])(pint(?!eres)|desconch|rozadura|aranazo)/],
  [/seguridad/,/(?<![a-z])(extintor|camaras?(?![a-z])|videovigilancia|cctv|alarma|incendio)/],
  [/presupuesto/,/(?<![a-z])(presupuest|precio|oferta|coste|cuesta|factura|iva(?![a-z]))|€/],
  [/incidencia|averia/,/(?<![a-z])(averia|rot[oa]s?(?![a-z])|fundid|no funciona|desperfect|danad|desconch|parpade|atascad|gotera|fuga|inunda|entra (el )?agua|desborda|grieta)/],
  [/trabajo|obra/,/(?<![a-z])(trabajo|obra|reparar|reparaci|arregl|instalaci|mantenimiento|pendiente)/],
  [/iluminaci/,/(?<![a-z])(iluminaci|bombilla|luz(?![a-z])|luces|fluorescent|emergencia)/],
  [/puerta/,/(?<![a-z])(puerta|porton)/]];
/* La carpeta que mejor encaja: se elige la principal y se va bajando mientras alguna subcarpeta encaje. Manda lo buscado; después, lo que dicen los comentarios */
function chatPlace(dirs,what,l){
  const q=fold(what),ts=l.map(p=>fold(p.t));
  const test=name=>{const n=fold(name).trim(),r=SUBJECTS.filter(s=>s[0].test(n)).map(s=>s[1]);
    const num=n.match(/^(bloque|portal)\s*(\d+)$/),w=num?['(bloque|portal) '+num[2]+'(?!\\d)']:(n.match(/[a-z]{4,}/g)||[]).map(x=>x.replace(/e?s$/,''));
    if(w.length&&!/^revision/.test(n))r.push(new RegExp('(?<![a-z])('+w.join('|')+')'));return t=>r.some(x=>x.test(t))};
  const pts=d=>{const f=test(d.name);return(f(q)?12:0)+ts.filter(f).length/Math.max(1,ts.length)*6};
  const kids=t=>dirs.filter(d=>d.trail.length==t.length&&d.trail[d.trail.length-1].id==t[t.length-1].id&&!(t.length==1&&(WHATS.test(fold(d.name))||apartName(d))));
  let t=[root];
  for(;;){
    const best=kids(t).map(d=>{const own=pts(d);return{d,p:own+(own?Math.max(0,...kids([...t,d]).map(k=>test(k.name)(q)?8:0)):0)}}).filter(x=>x.p>=(t.length>1?1.5:.1)).sort((a,b)=>b.p-a.p)[0];
    if(!best)return t;t=[...t,{id:best.d.id,name:best.d.name}];
  }
}
const chatWhat=()=>{const t=$('where').textContent;return(t.match(/«(.+)»/)?.[1]||t.split('›').pop()).trim()};
/* Elegir carpeta en un diálogo: recuadro con la propuesta y lista para cambiarla */
function placer(dirs,to,label='Carpeta propuesta'){
  let mine=false,open=false;
  const dest=el('div',{className:'dest'}),nav=el('div',{className:'pcl nav_',hidden:true}),swap=btn('Elegir otra carpeta',()=>{open=!open;draw();if(open)nav.scrollIntoView({block:'nearest'})},true);
  const go=t=>{to=t;mine=true;draw()};
  function draw(){
    dest.replaceChildren(ic('folder'),el('span',{},el('small',{textContent:mine?'Se guardará en':label}),el('strong',{textContent:to.map(x=>x.name).join(' › ')})));
    swap.textContent=open?'Vale, en esta carpeta':'Elegir otra carpeta';nav.hidden=!open;if(!open)return;
    const row=(i,t,f)=>el('button',{type:'button',className:'cmd',onclick:f},ic(i),el('span',{textContent:t}));
    const kids=dirs.filter(d=>d.trail.length==to.length&&d.trail[d.trail.length-1].id==to[to.length-1].id).sort((a,b)=>ESN.compare(a.name,b.name));
    nav.replaceChildren(...(to.length>1?[row('up','Subir a '+(to[to.length-2].id?to[to.length-2]:root).name,()=>go(to[to.length-2].id?to.slice(0,-1):[root]))]:[]),...kids.map(d=>row('folder',d.name,()=>go([...to,{id:d.id,name:d.name}]))),...(kids.length?[]:[para('No hay más carpetas dentro.')]));
  }
  draw();return{items:[dest,swap,nav],get to(){return to},set:go,propose(t){if(!mine){to=t;draw()}}};
}
// Lee las carpetas sin tocar lo que se ve en pantalla; nada si mientras tanto se ha cambiado de sitio
async function dirsNow(){
  toast('Leyendo tus carpetas…');const at=seq,m=$('msg'),was=[m.className,[...m.childNodes],m.hidden],all=await everything();
  $('toast').hidden=true;if(at!=seq)return null;m.className=was[0];m.replaceChildren(...was[1]);m.hidden=was[2];return all.filter(isDir);
}
const today_=()=>new Date().toLocaleDateString('es',{day:'2-digit',month:'2-digit',year:'numeric'}).replace(/\//g,'-');
const freeName=(names,stem,ext)=>{let n=stem+ext;for(let i=2;names.has(fold(n));i++)n=stem+' ('+i+')'+ext;names.add(fold(n));return n};

async function chatSave(){
  online();const l=chatList();if(!l.length)return;const what=chatWhat(),dirs=await dirsNow();if(!dirs)return;
  const day=today_(),on=new Set(l),picked=()=>l.filter(p=>on.has(p)),pl=placer(dirs,chatPlace(dirs,what,l));
  const who=p=>[p.s,p.d?new Date(p.d).toLocaleDateString('es',{day:'numeric',month:'short',year:'numeric'}):''].filter(Boolean).join(' · ');
  const name=el('input',{value:'WhatsApp - '+cut_(what.replace(/[\\/:*?"<>|]/g,' ').replace(/\s+/g,' '),50)+' - '+day+'.txt',ariaLabel:'Nombre del fichero'});
  const tally=el('p',{className:'muted'}),boxes=l.map(p=>{const c=el('input',{type:'checkbox',checked:true,ariaLabel:'Incluir este comentario',onchange:()=>{c.checked?on.add(p):on.delete(p);if(on.size)pl.propose(chatPlace(dirs,what,picked()));sum()}});return el('label',{className:'r'},c,el('span',{},el('strong',{textContent:who(p)||p.f.name}),el('small',{textContent:cut_(p.t,140)})))});
  const save=btn('Guardar aquí',async()=>{
    const go_=picked();let n=name.value.trim().replace(/[\\/]/g,'-');if(!go_.length)return;if(!n){name.focus();tally.textContent='Escribe un nombre para el fichero.';return}if(!/\.txt$/i.test(n))n+='.txt';
    save.disabled=true;if(!busy)stop=false;
    try{
      const at=pl.to,id=at[at.length-1].id;n=freeName(new Set((await query(`'${id}' in parents and trashed=false`)).map(f=>fold(f.name))),n.slice(0,-4),".txt");
      const src=[...new Set(go_.map(p=>p.f.name))].join(', '),txt=['COMENTARIOS DEL GRUPO DE WHATSAPP','Sobre: '+what,'Guardado el '+day+'. Sacado de: '+src,'',...go_.flatMap(p=>[...(who(p)?[who(p)]:[]),p.t.replace(/\+?\d[\d ]{8,}\d/g,'[teléfono]'),''])].join('\r\n');
      const f=await sendFile(new File(['\ufeff'+txt],n,{type:'text/plain',lastModified:Date.now()}),id,null,()=>{});tree=null;$('dlg').close();
      toast('Guardado «'+n+'» en '+at.map(x=>x.name).join(' › '),async()=>{await patch(f.id,{},{trashed:true});tree=null;toast('El fichero «'+n+'» está en la papelera de Drive')});
    }catch(e){tally.textContent='No se pudo guardar: '+e.message}finally{save.disabled=!on.size}
  },true);save.className='pri';
  const sum=()=>{tally.textContent=count(on.size,'comentario marcado','comentarios marcados')+' de '+l.length;save.disabled=!on.size};sum();
  dialog('Guardar en un fichero de texto',[el('label',{},'Nombre del fichero',name),...pl.items,tally,el('div',{className:'pcl'},...boxes),save],'Cancelar');
}

/* ---------- Hacer fotos, vídeos o audios y guardarlos en su carpeta ---------- */
/* En el móvil y la tablet se abre su cámara. En el PC, una ventana propia con la cámara del ordenador; si no hay cámara o micrófono, sus botones no salen (hasCam, hasMic) */
let hasCam=!PC,hasMic=!PC;
const takePhoto=()=>shoot(false),takeVideo=()=>shoot(true);
async function lookCam(){const l=await navigator.mediaDevices?.enumerateDevices().catch(()=>[])||[],on=l.some(x=>x.kind=='videoinput'),mic=l.some(x=>x.kind=='audioinput');if(on!=hasCam||mic!=hasMic){hasCam=on;hasMic=mic;side()}}
if(PC){lookCam();navigator.mediaDevices?.addEventListener('devicechange',lookCam)}
async function shoot(video){
  online();if(!PC)return $(video?'vid':'cam').click();if($('shoot'))return;
  let st=null,rec=null,shut=false,clock=0;
  const eye=el('video',{muted:true,autoplay:true,playsInline:true,hidden:true}),say=el('p',{className:'muted',role:'status',textContent:'Abriendo la cámara… Si el navegador pide permiso, pulsa Permitir.'});
  const go=el('button',{type:'button',className:'pri',textContent:video?'Empezar a grabar':'Hacer foto',disabled:true}),cams=el('select',{ariaLabel:'Cámara',hidden:true});
  const no=el('button',{type:'button',textContent:'Cancelar',onclick:()=>bye()});
  const d=el('dialog',{id:'shoot',ariaLabel:video?'Grabar vídeo':'Hacer foto'},el('h3',{textContent:video?'Grabar vídeo':'Hacer foto'}),eye,cams,say,go,no);
  const free=()=>{st?.getTracks().forEach(t=>{t.onended=null;t.stop()});st=null};
  const keep=f=>{bye();return guard(photoSave)([f])};
  const recording=()=>rec?.state=='recording';
  d.onkeydown=e=>e.stopPropagation();
  // Escape mientras graba: se para y se conserva lo grabado
  d.addEventListener('cancel',e=>{if(recording()){e.preventDefault();rec.stop()}});
  // Se retira en el acto: el aviso «close» llega tarde y un segundo clic rápido se perdería
  const bye=()=>{if(shut)return;shut=true;clearInterval(clock);if(recording()){rec.onstop=null;rec.stop()}free();d.close();d.remove()};d.addEventListener('close',bye);
  const start=async id=>{
    free();go.disabled=true;const v={width:{ideal:1920},height:{ideal:1080},...(id?{deviceId:{exact:id}}:{})};let mute=false,s;
    try{
      if(!navigator.mediaDevices?.getUserMedia)throw Object.assign(Error(),{name:'NotFoundError'});
      try{s=await navigator.mediaDevices.getUserMedia({video:v,audio:video})}
      catch(e){if(!video)throw e;s=await navigator.mediaDevices.getUserMedia({video:v});mute=true}
    }catch(e){
      if(shut)return;eye.hidden=true;
      say.textContent=e.name=='NotFoundError'?'Este ordenador no tiene cámara, o no está enchufada. Conecta una y vuelve a intentarlo.':e.name=='NotAllowedError'?'El navegador no tiene permiso para usar la cámara. Dáselo en el icono que hay junto a la dirección.':'No se pudo abrir la cámara; quizá la esté usando otro programa. Ciérralo y vuelve a intentarlo.';
      go.textContent='Volver a intentarlo';go.disabled=false;go.onclick=()=>start();return;
    }
    if(shut)return s.getTracks().forEach(t=>t.stop());
    st=s;eye.srcObject=s;eye.hidden=false;await eye.play().catch(()=>{});if(shut)return;
    say.textContent=mute?'No hay micrófono: el vídeo se grabará sin sonido.':'';go.textContent=video?'Empezar a grabar':'Hacer foto';go.disabled=false;go.onclick=guard(video?film:snap);
    s.getVideoTracks()[0].onended=()=>{if(recording())rec.stop();else start()};
    const l=(await navigator.mediaDevices.enumerateDevices()).filter(x=>x.kind=='videoinput'),on=s.getVideoTracks()[0].getSettings().deviceId;
    cams.replaceChildren(...l.map((x,i)=>new Option(x.label||'Cámara '+(i+1),x.deviceId,false,x.deviceId==on)));cams.hidden=l.length<2;cams.onchange=()=>start(cams.value);
  };
  const snap=async()=>{
    const c=el('canvas',{width:eye.videoWidth,height:eye.videoHeight});c.getContext('2d').drawImage(eye,0,0);
    const b=await new Promise(r=>c.toBlob(r,'image/jpeg',.92));if(!b)throw Error('la cámara no ha dado imagen');
    if(!shut)await keep(new File([b],'foto.jpg',{type:'image/jpeg',lastModified:Date.now()}));
  };
  const film=()=>{
    const type=['video/mp4;codecs=avc1.640028,mp4a.40.2','video/mp4','video/webm'].find(t=>MediaRecorder.isTypeSupported(t))||'',parts=[],t0=Date.now();
    rec=new MediaRecorder(st,type?{mimeType:type}:{});
    rec.ondataavailable=e=>{if(e.data.size)parts.push(e.data)};
    rec.onstop=()=>{const t=(rec.mimeType||type||'video/webm').split(';')[0];if(!parts.length){bye();return toast('No se ha grabado nada')}keep(new File([new Blob(parts,{type:t})],t=='video/mp4'?'video.mp4':'video.webm',{type:t,lastModified:Date.now()}))};
    rec.start(1000);const tell=()=>{const n=Math.floor((Date.now()-t0)/1000);say.textContent='● Grabando '+Math.floor(n/60)+':'+String(n%60).padStart(2,'0')};tell();clock=setInterval(tell,500);
    cams.hidden=true;go.textContent='Parar y guardar';go.onclick=()=>{if(recording())rec.stop()};no.textContent='Cancelar sin guardar';
  };
  document.body.append(d);d.showModal();await start();
}
/* Grabar audio: ventana propia en todos los aparatos, porque no todos los Android traen grabadora */
async function tape(){
  hush();online();if($('shoot'))return;
  let st=null,rec=null,shut=false,clock=0,ctx=null,lock=null,run=0,from=0,top=0,n_=0,sure=false;
  const time=el('p',{className:'tape',textContent:'0:00'}),lvl=el('i'),bar=el('span',{className:'bar',title:'Nivel de sonido'},lvl),say=el('p',{className:'muted',role:'status',textContent:'Abriendo el micrófono… Si sale un permiso, pulsa Permitir.'});
  const go=el('button',{type:'button',className:'pri',textContent:'Empezar a grabar',disabled:true}),wait=el('button',{type:'button',textContent:'Pausar',hidden:true}),mics=el('select',{ariaLabel:'Micrófono',hidden:true});
  const live=()=>!!rec&&rec.state!='inactive',secs=()=>(run+(rec?.state=='recording'?Date.now()-from:0))/1000;
  const no=el('button',{type:'button',textContent:'Cancelar',onclick:()=>{if(live()&&secs()>5&&!sure){sure=true;no.textContent='Pulsa otra vez para descartar lo grabado';setTimeout(()=>{sure=false;if(live())no.textContent='Cancelar sin guardar'},4000);return}bye()}});
  const d=el('dialog',{id:'shoot',ariaLabel:'Grabar audio'},el('h3',{textContent:'Grabar audio'}),time,bar,mics,say,go,wait,no);
  const free=()=>{clearInterval(clock);ctx?.close().catch(()=>{});ctx=null;st?.getTracks().forEach(t=>{t.onended=null;t.stop()});st=null;lvl.style.width='0'};
  const bye=()=>{if(shut)return;shut=true;if(live()){rec.onstop=null;rec.stop()}free();lock?.release().catch(()=>{});d.close();d.remove()};
  d.onkeydown=e=>e.stopPropagation();
  // Atrás o Escape mientras graba: se para y se conserva lo grabado
  d.addEventListener('cancel',e=>{if(e.target==d&&live()){e.preventDefault();rec.stop()}});
  d.addEventListener('close',()=>{if(live())rec.stop();else bye()});
  const tick=()=>{const s=Math.floor(secs());time.textContent=Math.floor(s/60)+':'+String(s%60).padStart(2,'0')};
  const start=async id=>{
    const n=++n_;free();go.disabled=true;top=0;let s;const get=x=>navigator.mediaDevices.getUserMedia({audio:x?{deviceId:{exact:x}}:true});
    try{
      if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)throw Object.assign(Error(),{name:'NotFoundError'});
      try{s=await get(id)}catch(e){if(!id||e.name=='NotAllowedError')throw e;s=await get()}
    }catch(e){
      if(shut||n!=n_)return;
      say.textContent=e.name=='NotFoundError'?'No encuentro ningún micrófono.':e.name=='NotAllowedError'?(DROID?'Falta el permiso del micrófono. Dáselo en Ajustes de Android, Aplicaciones, Teixugueiras (o Chrome), Permisos.':'Falta el permiso del micrófono. Dáselo en el icono que hay junto a la dirección.'):'No se puede abrir el micrófono; quizá lo esté usando otro programa.';
      go.textContent='Volver a intentarlo';go.disabled=false;go.onclick=()=>start();return;
    }
    if(shut||n!=n_)return s.getTracks().forEach(t=>t.stop());
    st=s;const now=s.getAudioTracks()[0],on=now.getSettings().deviceId,t0=Date.now();
    say.textContent='';go.textContent='Empezar a grabar';go.disabled=false;go.focus();go.onclick=guard(roll);
    now.onended=()=>{if(live())rec.stop();else start()};
    ctx=new AudioContext();ctx.resume();const a=ctx.createAnalyser(),b=new Float32Array(a.fftSize);ctx.createMediaStreamSource(s).connect(a);
    clock=setInterval(()=>{
      a.getFloatTimeDomainData(b);let m=0;for(const x of b)m=Math.max(m,Math.abs(x));top=Math.max(top,m);lvl.style.width=Math.min(100,Math.sqrt(m)*130)+'%';tick();
      if(rec?.state!='paused')say.textContent=top<.002&&Date.now()-t0>2500?'No entra sonido por este micrófono. Mira si está silenciado'+(PC?' o elige otro.':'.'):live()?'● Grabando':'';
    },100);
    const l=(await navigator.mediaDevices.enumerateDevices()).filter(x=>x.kind=='audioinput'&&!['default','communications'].includes(x.deviceId));if(shut||n!=n_)return;
    const cur=l.find(x=>x.deviceId==on)||l.find(x=>now.label.endsWith(x.label));
    mics.replaceChildren(...l.map((x,i)=>new Option(x.label.replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)$/i,'')||'Micrófono '+(i+1),x.deviceId,false,x==cur)));mics.hidden=!PC||l.length<2||live();mics.onchange=()=>{cfg.mic=mics.value;saveCfg();start(cfg.mic)};
  };
  const roll=()=>{
    const type=['audio/mp4;codecs=mp4a.40.2','audio/webm;codecs=opus','audio/webm'].find(t=>MediaRecorder.isTypeSupported(t))||'',parts=[];
    rec=new MediaRecorder(st,{...(type?{mimeType:type}:{}),audioBitsPerSecond:96000});
    rec.ondataavailable=e=>{if(e.data.size)parts.push(e.data)};
    rec.onstop=()=>{const t=(rec.mimeType||type||'audio/webm').split(';')[0];bye();if(!parts.length)return toast('No se ha grabado nada');guard(photoSave)([new File([new Blob(parts,{type:t})],t=='audio/mp4'?'audio.m4a':'audio.weba',{type:t,lastModified:Date.now()})])};
    rec.start(1000);from=Date.now();
    // Que no se apague la pantalla mientras graba
    navigator.wakeLock?.request('screen').then(l=>{if(shut)l.release();else lock=l}).catch(()=>{});
    mics.hidden=true;wait.hidden=false;wait.onclick=()=>{
      if(rec.state=='recording'){run+=Date.now()-from;rec.pause();wait.textContent='Seguir grabando';say.textContent='En pausa'}
      else if(rec.state=='paused'){rec.resume();from=Date.now();wait.textContent='Pausar'}
    };
    go.textContent='Parar y guardar';go.onclick=()=>{if(live())rec.stop()};no.textContent='Cancelar sin guardar';
  };
  document.body.append(d);d.showModal();await start(cfg.mic);
}
const isAud=f=>/^audio\//.test(f.type)||/\.(m4a|weba|mp3|ogg|opus|wav|aac)$/i.test(f.name);
const isVid=f=>!isAud(f)&&(/^video\//.test(f.type)||/\.(mp4|3gp|webm|mkv|mov)$/i.test(f.name));
/* La carpeta que se está viendo o, si hay una sola carpeta marcada, esa */
function lookingAt(){
  const cut=t=>t.map(x=>({id:x.id,name:x.name})),one=sel.size==1?[...sel.values()][0]:null,t=mode=='folder'&&here()?.id?stack:null;
  if(one&&isDir(one)&&mode!='trash'){if(t)return cut([...t,one]);if(one.trail?.length&&!one.loose)return cut([...one.trail,one])}
  return cut(t||[root]);
}
let shots=null;
async function photoSave(files,at0,text0=''){
  if(!files.length)return;if(shots&&$('dlg').open)return shots(files);
  const at_=at0||lookingAt(),dirs=await dirsNow().catch(e=>{toast('No se pudieron leer tus carpetas: '+e.message);return null})||dirs_;
  if(shots&&$('dlg').open)return shots(files);
  const list=[];let gone=false,saving=false,last=()=>{};
  const p=placer([...dirs,...outside.filter(isDir)],at_,'Se guardará en');
  const hint=el('button',{type:'button',className:'cmd hint',hidden:true});
  // Al escribir no se cambia la carpeta: solo se ofrece otra si encaja mejor
  const what=el('input',{placeholder:'Por ejemplo: gotera garaje',ariaLabel:'De qué es',value:text0,oninput:()=>advise()});
  const advise=()=>{const t=what.value.trim(),b=t?chatPlace(dirs,t,[]):[];hint.hidden=b.length<2||b[b.length-1].id==p.to[p.to.length-1].id;
    if(!hint.hidden){hint.replaceChildren(ic('folder'),el('span',{textContent:'Mejor en '+b.slice(1).map(x=>x.name).join(' › ')}));hint.onclick=()=>{p.set(b);hint.hidden=true}}};
  const row=el('div',{className:'shots'}),auds=el('div'),tally=el('p',{className:'muted'});
  const again=el('div',{className:'again'},...(hasCam?[btn('Otra foto',takePhoto,true),btn('Otro vídeo',takeVideo,true)]:[]),...(hasMic?[btn('Otro audio',tape,true)]:[]));
  const tell=l=>{const v=l.filter(isVid).length,a=l.filter(isAud).length,f=l.length-v-a;return[f&&count(f,'foto','fotos'),v&&count(v,'vídeo','vídeos'),a&&count(a,'audio','audios')].filter(Boolean).join(', ').replace(/, ([^,]*)$/,' y $1')};
  const add=l=>{for(const f of l){const url=URL.createObjectURL(f),s={f,url},v=isVid(f);
    if(isAud(f)){s.b=el('div',{className:'aud'},el('audio',{src:url,controls:true}),el('button',{type:'button',title:'Quitar este audio',ariaLabel:'Quitar este audio',onclick:()=>{if(saving)return;list.splice(list.indexOf(s),1);URL.revokeObjectURL(url);s.b.remove();sum()}},ic('close')));list.push(s);auds.append(s.b);continue}
    const b=el('button',{type:'button',title:v?'Quitar este vídeo':'Quitar esta foto',ariaLabel:v?'Quitar este vídeo':'Quitar esta foto',onclick:()=>{if(saving)return;list.splice(list.indexOf(s),1);URL.revokeObjectURL(url);b.remove();sum()}},v?el('video',{src:url+'#t=0.1',muted:true,playsInline:true,preload:'metadata'}):el('img',{src:url,alt:''}),...(v?[el('i',{textContent:'Vídeo'})]:[]),ic('close'));s.b=b;list.push(s);row.append(b)}sum()};
  const save=btn('Guardar aquí',async()=>{
    if(busy)throw Error('espera a que termine la tarea en curso ('+busy+')');
    const at=p.to,to=at[at.length-1].id,text=what.value.trim(),clean=text.replace(/[\\/:*?"<>|]/g,' ').replace(/\s+/g,' ').trim(),done=[],all=list.map(s=>s.f);
    save.disabled=saving=true;again.inert=true;stop=false;busy='Guardando '+tell(all);
    try{
      const names=new Set((await query(`'${to}' in parents and trashed=false`)).map(f=>fold(f.name)));
      while(list.length){
        const s=list[0],v=isVid(s.f),a=isAud(s.f),n=freeName(names,(clean||(a?'Audio':v?'Vídeo':'Foto'))+' - '+today_(),(s.f.name.match(/\.\w+$/)||[a?'.m4a':v?'.mp4':'.jpg'])[0].toLowerCase());
        let at_1=0;const say=x=>{at_1=x;const m='Subiendo «'+n+'» · '+Math.round(x*100)+' %';tally.textContent=m;if(gone){$('job').hidden=false;progress(m,x)}};last=()=>say(at_1);say(0);
        done.push(await sendFile(new File([s.f],n,{type:s.f.type||(v?'video/mp4':'image/jpeg'),lastModified:s.f.lastModified}),to,null,say));
        list.shift();URL.revokeObjectURL(s.url);s.b.remove();
      }
      if(!gone)$('dlg').close();await reload();
      toast(tell(all)+' en '+at.map(x=>x.name).join(' › '),async()=>{for(const f of done)await patch(f.id,{},{trashed:true});await reload();toast('Están en la papelera de Drive')});
    }catch(e){tree=null;const rest=list.map(s=>s.f);
      if(gone){busy='';$('job').hidden=true;if(e.message=='cancelado')toast('Subida cancelada');else{toast('No se pudo guardar: '+e.message);if(!$('dlg').open)photoSave(rest,at,text)}}
      else tally.textContent=(done.length?done.length+' ya en Drive. ':'')+'No se pudo guardar el resto: '+e.message+'. Pulsa otra vez para reintentar.';
    }finally{busy='';$('job').hidden=true;saving=false;save.disabled=!list.length;again.inert=false}
  },true);save.className='pri';
  const sum=()=>{save.disabled=saving||!list.length;tally.textContent=list.length?tell(list.map(s=>s.f))+(list.some(s=>!isAud(s.f))?'. Toca una miniatura para quitarla.':'. Puedes escuchar antes de guardar.'):'No queda nada que guardar.'};
  add(files);shots=add;advise();
  dialog('Guardar en Drive',[row,auds,again,el('label',{},'¿De qué es? (opcional)',what),...p.items,hint,tally,save],'Cancelar');
  // Si se cierra a media subida, sigue por detrás para no perder lo grabado
  $('dlg').addEventListener('close',()=>{shots=null;if(saving){gone=true;last();toast('Se sigue guardando. No cierres la app.')}else list.forEach(s=>URL.revokeObjectURL(s.url))},{once:true});
}

/* ---------- Resumen hablado de una búsqueda ---------- */
const TTS=window.speechSynthesis;let talking=0,talkN=0,money_=null,moneyWait=null;
const voices=()=>TTS?TTS.getVoices().filter(v=>/^es([-_]|$)/i.test(v.lang)).sort((a,b)=>b.localService-a.localService||/es.ES/i.test(b.lang)-/es.ES/i.test(a.lang)):[];
if(TTS){TTS.getVoices();addEventListener('pagehide',()=>TTS.cancel())}
const talkFace=()=>{const b=$('talk');if(b)b.replaceChildren(ic(talking?'close':'sound'),talking?'Parar la voz':'Escuchar resumen')};
const hush=()=>{talking=0;TTS?.cancel();talkFace()};
/* Velocidad de la voz: se cambia con su botón, también mientras habla (repite la frase a la nueva velocidad) */
const RATES=[1,1.25,1.5,1.75,2],rate_=()=>RATES.includes(cfg.vel)?cfg.vel:1,rateText=r=>(r+'').replace('.',',')+'×';
const rateFace=()=>{const b=$('rate');if(b){b.replaceChildren(ic('speed'),rateText(rate_()));b.title=b.ariaLabel='Velocidad de la voz: '+rateText(rate_())+'. Pulsa para cambiarla'}};
function setRate(r){cfg.vel=r;saveCfg();rateFace();if(talking&&utter.now){utter.again=true;TTS.cancel()}}
const talkBtn=()=>{const b=el('button',{id:'talk',onclick:()=>talking?hush():guard(talk)()}),v=el('button',{id:'rate',onclick:()=>setRate(RATES[(RATES.indexOf(rate_())+1)%RATES.length])}),f=document.createDocumentFragment();f.append(b,v);queueMicrotask(()=>{talkFace();rateFace()});return f};
async function utter(t){const id=talking;do{utter.again=false;await utter1(t);if(utter.again)await sleep(120)}while(utter.again&&talking==id)}
function utter1(t){return new Promise(ok=>{
  const u=utter.now=new SpeechSynthesisUtterance(t),v=voices().find(v=>v.name==cfg.voz)||voices()[0],end=()=>{clearTimeout(w);if(utter.now==u)utter.now=null;ok()},w=setTimeout(end,6000+t.length*160);
  u.lang=(v?.lang||'es-ES').replace('_','-');if(v)u.voice=v;u.rate=rate_();u.onend=end;u.onerror=e=>{if(!['canceled','interrupted'].includes(e.error)){hush();toast('No se ha podido leer el resumen en voz alta.')}end()};TTS.speak(u)})}
// Para la voz, el nombre del archivo se queda en lo que distingue: sin extensión, fechas, códigos, versiones ni el nombre de la comunidad, y en cinco palabras como mucho
const clear_=f=>/[a-záéíóúüñ]{4}/i.test(f.name.replace(/\.[a-z0-9]{2,5}$/i,'').replace(/[_\-.]+/g,' ').replace(/\S*\d{5,}\S*/g,' ').replace(/\b(scan|whatsapp|image|imagen|document|documento)\b/gi,' '));
const LINKS_=/^(de|del|la|las|el|los|y|e|o|en|a|al|un|una|por|para|con|sin|que|se)$/i;
function sayName(f){
  const dir=isDir(f);if(!dir&&!clear_(f))return look(f)=='image'?'una foto sin nombre claro':'un documento sin nombre claro';
  const raw=(dir?f.name:f.name.replace(/\.[a-z0-9]{2,5}$/i,'')).normalize('NFC'),flat=s=>s.replace(/[_\-–.,;:()[\]+]+/g,' ').replace(/\s+/g,' ').trim(),y=yearOf(f);
  let n=raw.replace(/([a-záéíóúñ])([A-ZÁÉÍÓÚÑ])/g,'$1 $2').replace(/(?<!\d)(\d{4}[-_. ]\d{1,2}[-_. ]\d{1,2}|\d{1,2}[-_. ]\d{1,2}[-_. ]\d{4}|\d{1,2}[-_.]\d{1,2}[-_.]\d{2})(?!\d)/g,' ').replace(/\(\d+\)/g,' ').replace(/^\s*\d{1,2}\s*(?:[.)_-]+\s*|\s+)(?=\p{L})/u,'').replace(/\b((?:19|20)\d\d)\s*[-–]\s*((?:19|20)\d\d)\b/g,'$1 a $2');
  if(!dir)n=n.replace(/\b(comunidad|com|cdad)\.?\s+(de\s+)?(propietarios|vecinos)\b|\bc\.\s?p\.?(?=\s|$)/gi,' ').replace(/teixug[ue]+iras[\s_.-]*(n?[º°]?\s*11)?(?!\d)/gi,' ').replace(/\b(con\s+)?iva(\s+incluido)?\b/gi,' ');
  n=flat(n).split(' ').filter(w=>!/^(copia|escanead[oa]s?|scan|definitiv[oa]|def|v\d+|rev\d*|whatsapp)$/i.test(w)&&!(/\d{5,}/.test(w)||/\p{L}/u.test(w)&&/\d{3,}/.test(w)||/^[A-Z]{1,3}\d{2,}$/.test(w))&&!(!dir&&w==y)&&!(/^\d{4}$/.test(w)&&!/^(19|20)\d\d$/.test(w)));
  if(!n.some(w=>/\p{L}{3}/u.test(w))){if(!dir)return'un documento de la comunidad';n=flat(raw).split(' ')}
  const out=[];let k=0;for(const w of n){if(!LINKS_.test(w)&&!/^\d+$/.test(w)&&++k>5)break;out.push(LINKS_.test(w)||/^\p{Lu}{4,}$/u.test(w)&&/[AEIOUÁÉÍÓÚ]/.test(w)?w.toLowerCase():w)}
  while(out.length>1&&LINKS_.test(out[out.length-1]))out.pop();while(out.length>1&&LINKS_.test(out[0]))out.shift();
  return out.join(' ').replace(/^PPTO\b/i,'presupuesto').slice(0,60);
}
const sayList=l=>l.length>1?l.slice(0,-1).join(', ')+' y '+l[l.length-1]:l[0];
// Fecha breve: el mes si es de este año y, si no, solo el año
const sayDate=f=>{if(!f.modifiedTime)return'';const d=new Date(f.modifiedTime),n=new Date();return d.getFullYear()==n.getFullYear()?d.toLocaleDateString('es',{month:'long'}):d.getFullYear()+''};
const sayDay=t=>{const d=new Date(t),n=new Date(),k=Math.round((new Date(n.getFullYear(),n.getMonth(),n.getDate())-new Date(d.getFullYear(),d.getMonth(),d.getDate()))/864e5);return k==0?'Hoy':k==1?'Ayer':d.getFullYear()==n.getFullYear()?'El '+d.toLocaleDateString('es',{day:'numeric',month:'long'}):'En '+d.toLocaleDateString('es',{month:'long',year:'numeric'})};
/* Lo hablado va lo más corto posible: sin repetir lo que se ha pedido, ni fechas, ni carpetas, ni avisos que ya están en pantalla */
const saidWords=()=>new Set(keyWords(chatWhat()+' '+$('q').value).filter(w=>w.length>2));
function sayShort(f,said){
  if(!isDir(f)&&!clear_(f)||/^whats\s*app\b/i.test(f.name))return'';
  const out=[];let k=0,gap=false;
  for(const w of sayName(f).split(' ')){
    if(keyWords(w).some(x=>said.has(x))){while(out.length&&LINKS_.test(out[out.length-1]))out.pop();gap=true;continue}
    if(gap&&LINKS_.test(w))continue;gap=false;if(!LINKS_.test(w)&&++k>3)break;out.push(w);
  }
  while(out.length&&LINKS_.test(out[out.length-1]))out.pop();while(out.length&&LINKS_.test(out[0]))out.shift();
  return out.some(w=>/\p{L}{3}/u.test(w))&&!/^un documento de la/.test(out.join(' '))?out.join(' '):'';
}
// Para la voz: «un presupuesto», «una factura», «veintiún archivos», no «uno presupuesto»
const sayCount=(n,one,many)=>{const f=/a$/.test(one)?'una':'un',d={2:'veinti',3:'treinta y ',4:'cuarenta y ',5:'cincuenta y ',6:'sesenta y ',7:'setenta y ',8:'ochenta y ',9:'noventa y '}[Math.floor(n/10)];return n==1?f+' '+one:n<100&&n%10==1&&d?(d+f).replace('veintiun','veinti'+(f=='un'?'ún':'un'))+' '+many:count(n,one,many)};
const ownFiles=()=>shown.filter(f=>!(f.trail?.length>1&&WHATS.test(fold(f.trail[1].name))));
function voiceSummary(){
  // El propio chat no cuenta como archivo: lo que dice se lee aparte
  const own=ownFiles(),all=own.length||chatList().length?own:shown,files=all.filter(f=>!isDir(f)),dirs=all.length-files.length,said=saidWords(),note=lastPaint[1].note||'',out=[];
  if(!all.length)return chatList().length?[]:['No hay nada.'];
  if(/^Ningún documento tiene todas/.test(note))out.push('Coincide solo en parte.');else if(/^No se ha podido/.test(note))out.push('No he podido mirar dentro de los documentos.');
  let names=[...new Map((files.length?files:all).map(f=>sayShort(f,said)).filter(Boolean).map(n=>[fold(n),n])).values()];
  // «Factura» sobra si también se dice «Factura garaje»
  const inn=(a,b)=>a!=b&&fold(a).split(' ').every(w=>fold(b).split(' ').includes(w));names=names.filter(a=>!names.some(b=>inn(a,b))).slice(0,3);
  out.push((files.length?sayCount(files.length,'archivo','archivos'):sayCount(dirs,'carpeta','carpetas'))+(names.length?': '+sayList(names):'')+'.');
  return out;
}
async function talk(){
  if(!TTS)throw Error('este navegador no puede leer en voz alta');
  hush();const id=talking=++talkN;talkFace();
  if(!ownFiles().length){await chat_?.wait;if(talking!=id)return}
  for(const s of voiceSummary()){await utter(s);if(talking!=id)return}
  await chat_?.wait;if(talking!=id)return;for(const s of chatSay()){await utter(s);if(talking!=id)return}
  // Los importes tardan más en leerse: se dicen al final
  await moneyWait;for(let i=0;i<20&&talking==id&&moneyQ.length+moneyRun;i++)await sleep(1000);
  if(talking!=id)return;const m=moneySay();if(m)await utter(m);
  if(talking==id)hush();
}
/* «2 facturas, 500 euros»; si ya se había pedido «facturas», solo la cifra */
function moneySay(){
  if(!money_)return'';const said=saidWords(),nm={factura:['factura','facturas'],presupuesto:['presupuesto','presupuestos']};
  const p=Object.keys(nm).filter(k=>money_[k]).map(k=>{const c=euros(money_[k].t).replace(/,00(?=\s*€)/,'').replace(/\s*€/,' euros'),n=money_[k].n;return said.has(k)?(n>1?'Suman ':'')+c:sayCount(n,...nm[k])+', '+c});
  return p.length?(moneyQ.length+moneyRun?'De momento, ':'')+p.join('; ')+'.':'';
}

/* ---------- Búsqueda por voz ---------- */
const NOISE=/^(de|del|la|las|el|los|y|e|en|a|al|un|una|por|para|con|que|me|se|lo)$/;
const keyWords=t=>fold(t).replace(/[^a-z0-9ñ\s]/g,' ').split(/\s+/).filter(w=>w&&!NOISE.test(w)).map(w=>w.length>4?w.replace(/(es|s)$/,''):w);
/* «dos mil veinticuatro» → «2024» */
const YEARWORDS=['diez','once','doce','trece','catorce','quince','dieciseis','diecisiete','dieciocho','diecinueve','veinte','veintiuno','veintidos','veintitres','veinticuatro','veinticinco','veintiseis','veintisiete','veintiocho','veintinueve','treinta'];
const yearDigits=t=>t.replace(/\bdos\s+mil\s+([a-záéíóúñ]+)/gi,(a,w)=>{const i=YEARWORDS.indexOf(fold(w));return i<0?a:String(2010+i)});
/* Palabras de relleno de una petición hablada: lo que queda es lo que hay que buscar */
const FILLER=/^(busc\w*|encuentr\w*|encontr\w*|localiz\w*|quier\w*|quisiera|necesit\w*|pued\w*|podria\w*|muestr\w*|mostr\w*|ensen\w*|abr[ea]\w*|abrir|saca\w*|dame|dime|ver|veas?|haz\w*|hacer|favor|hola|oye|vale|bueno|pues|document\w*|archivos?|carpetas?|ficheros?|papel(es)?|cosas?|resultados?|busquedas?|conteng\w*|contiene[ns]?|contener|contenido|inclu\w*|teng\w*|tiene[ns]?|hay|haya|habl\w*|aparec\w*|aparezc\w*|salg\w*|sale[ns]?|pong\w*|pone[ns]?|mencion\w*|trat(a|an|e|en|ando)|refier\w*|referent\w*|relacion\w*|relativ\w*|llam(a|an|e|en|ado|ada|ados|adas)|este|estan?|esten|sean?|son|es|palabras?|terminos?|dentro|interior|titulos?|nombres?|textos?|contenidos?|tod[oa]s?|cualquier\w*|algun\w*|su|sus|mi|mis|ese|esa|esos|esas|esto|estos|estas|eso|sobre|acerca|donde|cual\w*|como|tanto|tambien|bien|ya|sea|si|no|ni|u|sin|segun|desde|hasta|entre|unos|unas|lo|le|les|te|nos|mas|muy|del|con|que|ano)$/;
const LITERAL=/conteng|contenid|contien|dentro|titulo|nombre|palabra|texto|hable|aparec|aparez|mencion/;
const spokenWords=t=>[...new Set(t.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu,' ').split(/\s+/).filter(w=>{const f=fold(w);return f.length>1&&!NOISE.test(f)&&!FILLER.test(f)}))];
const forms=w=>[...new Set([w,w.replace(/s$/,''),w.replace(/es$/,''),/s$/.test(w)?w:w+(/[aeiouáéíóú]$/.test(w)?'s':'es')])].filter(x=>x.length>1);
/* Busca palabras a la vez en el nombre, en las carpetas y dentro de los documentos */
async function wordsSearch(list,any=false){
  online();const text=list.join(' '),n=begin('virtual',()=>wordsSearch(list,any));$('q').value=text;crumbs('Documentos con «'+text+'»');loading();
  askChat(n,list.map(w=>matcher(forms(w))),!any);
  const all=await pool();if(n!=seq)return;
  const hits=list.map(w=>matcher(forms(w))),ok=s=>any?hits.some(h=>h(s)):hits.every(h=>h(s)),out=[],seen_=new Set(),put=(f,group)=>{if(!seen_.has(f.id)){seen_.add(f.id);out.push({...f,group})}};
  all.filter(f=>ok(f.name+' '+(f.description||''))).forEach(f=>put(f,'Por el nombre'));
  const size=new Map();all.forEach(f=>f.trail.forEach(t=>size.set(t.id,(size.get(t.id)||0)+1)));
  all.filter(f=>{const p=f.trail.slice(1).filter(t=>size.get(t.id)<=100).map(t=>t.name).join(' / ');return p&&ok(f.name+' / '+p)}).forEach(f=>put(f,'Dentro de carpetas que coinciden'));
  const opt=note=>({keep:true,search:true,words:list.join(', '),note:note||(any?'Ningún documento tiene todas las palabras; estos tienen alguna.':''),empty:note||'No hay ningún documento con esas palabras.'});
  paint([...out],opt('Buscando también dentro de los documentos…'));
  let ids=new Set(),bad='';try{ids=await textIds(list,any)}catch(e){bad='No se ha podido buscar dentro de los documentos: '+e.message}
  if(n!=seq)return;all.filter(f=>ids.has(f.id)).forEach(f=>put(f,TEXTO));
  if(!out.length&&!any&&!bad&&list.length>1){keepScope();return wordsSearch(list,true)}
  paint(out,opt(bad));
}
/* «goteras de 2024» abre la búsqueda guardada Goteras con el año 2024; lo demás se busca por el nombre y, si no hay nada, dentro de los documentos */
async function spoken(said){
  online();let t=yearDigits(said).trim().replace(/[.?!¿¡]+/g,''),year=null;const now=new Date().getFullYear();
  t=t.replace(/\s*(?:(?:de|del|en)\s+)?(?:el\s+)?(?:este\s+año|año\s+actual)\b/i,()=>{year=now+'';return''}).replace(/\s*(?:(?:de|del|en)\s+)?(?:el\s+)?(?:año\s+)?\b(20[0-3]\d)\b/i,(a,y)=>{year=y;return''});
  $('type').value='';const list=spokenWords(t);
  if(!list.length)throw Error('no he entendido qué buscar. He oído «'+said+'»');
  if(year){if(![...$('year').options].some(o=>o.value==year))$('year').append(new Option(year,year));$('year').value=year}else $('year').value='';
  if(/\bcarpetas?\b/.test(fold(t))){
    if(!dirs_.length)await everything();const m=list.map(w=>matcher(forms(w))),c=dirs_.map(d=>({d,s:[...d.trail.slice(1).map(t=>t.name),d.name].join(' / ')})).filter(x=>m.every(h=>h(x.s))&&m.some(h=>h(x.d.name))).sort((a,b)=>a.s.length-b.s.length);
    if(c.length)return folderSearch(c[0].d.id);
  }
  const w=keyWords(list.join(' ')),fit=x=>{const k=keyWords(x.t);return w.length&&w.every(a=>k.includes(a))?w.length/k.length:0};let best=null;
  // Si pide palabras «dentro», «en el título»… se busca justo eso; si no, primero las búsquedas guardadas
  if(!LITERAL.test(fold(t)))for(const g of topics())for(const[s,x]of[[null,g],...g.sub.map(s=>[s,s])]){const p=fit(x);if(p&&(!best||p>best.p))best={p,g,s}}
  if(best)return topic(best.g.id,best.s?.id);
  await wordsSearch(list);
}
async function voice(){
  hush();
  online();const R=window.SpeechRecognition||window.webkitSpeechRecognition;if(!R)throw Error('este navegador no permite buscar por voz; usa Chrome o Edge');
  const START='Di lo que quieres buscar…',big=el('p',{className:'heard',textContent:'Abriendo el micrófono…'}),dot=el('div',{className:'mic'},ic('mic')),bar=el('i'),hint=el('p',{className:'mhint'}),pick_=el('select',{ariaLabel:'Micrófono'});
  let r=null,stream=null,ctx=null,timer=0,off=false,top=0,round=0,said='';const mute=new Set;
  const again=el('button',{type:'button',hidden:true,textContent:'Volver a hablar',onclick:()=>listen()});
  const release=()=>{clearInterval(timer);stream?.getTracks().forEach(t=>t.stop());stream=null;ctx?.close().catch(()=>{});ctx=null;bar.style.width='0'};
  const quiet_=()=>{const x=r;r=null;if(x){x.onend=x.onerror=x.onresult=null;try{x.abort()}catch(e){}}};
  const fail=t=>{big.textContent=t;again.hidden=false;dot.classList.remove('on')};
  const open=async()=>{
    release();const ask_=id=>navigator.mediaDevices.getUserMedia({audio:id?{deviceId:{exact:id}}:true});let s;
    try{s=await ask_(cfg.mic)}catch(e){if(!cfg.mic||e.name=='NotAllowedError')throw e;s=await ask_()}
    if(off){s.getTracks().forEach(t=>t.stop());return}stream=s;
    const now=s.getAudioTracks()[0],l=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind=='audioinput'),real=l.filter(d=>!['default','communications'].includes(d.deviceId)),id=now.getSettings().deviceId,cur=real.find(d=>d.deviceId==id)||real.find(d=>now.label.endsWith(d.label));
    pick_.replaceChildren(...real.map(d=>new Option(d.label.replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)$/i,'')||'Micrófono',d.deviceId)));if(cur)pick_.value=cur.deviceId;
    // Nivel de sonido, para ver a simple vista si el micrófono recoge la voz
    ctx=new AudioContext();ctx.resume();const a=ctx.createAnalyser(),b=new Float32Array(a.fftSize);ctx.createMediaStreamSource(s).connect(a);
    timer=setInterval(()=>{a.getFloatTimeDomainData(b);let m=0;for(const x of b)m=Math.max(m,Math.abs(x));top=Math.max(top,m);bar.style.width=Math.min(100,Math.sqrt(m)*130)+'%'},80);
  };
  // Escucha hasta que se pulse la flecha: si Chrome corta en una pausa, sigue y conserva lo ya dicho
  const show=()=>{big.textContent=said?'«'+said+'»':START;send.disabled=wipe.disabled=!said};
  let cold=0;
  const listen=async()=>{
    const n=++round;quiet_();top=DROID?1:0;again.hidden=true;hint.textContent='';if(!said)big.textContent='Abriendo el micrófono…';
    try{if(!DROID&&stream?.getAudioTracks()[0]?.readyState!='live')await open()}
    catch(e){return fail(e.name=='NotAllowedError'?'Falta el permiso del micrófono. Pulsa el icono que hay junto a la dirección, permite el micrófono y vuelve a probar.':e.name=='NotFoundError'?'No encuentro ningún micrófono conectado.':'No se puede abrir el micrófono; puede que lo esté usando otro programa.')}
    if(off||n!=round)return;
    const base=said;let last='',err='';const x=r=new R,t0=Date.now();x.lang='es-ES';x.interimResults=true;x.continuous=!DROID;
    // Un micrófono que da silencio absoluto está apagado o mudo: se prueba el siguiente y se recuerda el que sí recoja sonido
    setTimeout(()=>{if(off||r!=x||said||top>1e-4)return;mute.add(pick_.value);const o=[...pick_.options].find(o=>!mute.has(o.value));if(o){pick_.value=o.value;pick_.onchange()}},1300);
    setTimeout(()=>{if(r==x&&!said&&top<.002)hint.textContent='Por este micrófono no entra sonido. Mira si está silenciado o elige otro.'},2500);
    x.onresult=e=>{last=[...e.results].map(y=>y[0].transcript.trim()).filter(Boolean).join(' ');said=(base+' '+last).trim();hint.textContent='';show()};
    x.onerror=e=>{err=e.error};
    x.onend=()=>{
      if(off||r!=x)return;
      // La primera vez, Android a veces corta nada más empezar: se reintenta solo
      if(!err&&!last&&Date.now()-t0<=1500&&cold++<2)return setTimeout(()=>{if(!off&&r==x)listen()},300);
      if((!err||err=='no-speech')&&(last||!err&&Date.now()-t0>1500))return listen();
      const t={'not-allowed':'Chrome no deja usar el micrófono aquí.','audio-capture':'No se puede abrir el micrófono.',network:'No hay conexión con el servicio de voz.','no-speech':top<.002?'No entra sonido por este micrófono.':'No he entendido nada.'}[err]||'No se ha podido escuchar'+(err?' ('+err+')':'')+'.';
      if(said){show();again.hidden=false;dot.classList.remove('on');hint.textContent=err=='no-speech'?'He dejado de escuchar. Pulsa Buscar, o vuelve a hablar para añadir más.':t}
      else{fail(t);hint.textContent=top<.002?'Mira si está silenciado o elige otro micrófono.':DROID?'Pulsa «Volver a hablar» y prueba otra vez, más cerca.':'Si la barra casi no se mueve al hablar, elige otro micrófono o acércate más.'}
    };
    show();dot.classList.add('on');
    // Chrome escucha el micrófono elegido si se le pasa su pista; los navegadores que no lo admiten usan el predeterminado
    try{x.start(stream.getAudioTracks()[0])}catch(e){try{x.start()}catch(e2){fail('No se ha podido escuchar ('+e2.message+').')}}
  };
  const send=el('button',{type:'button',className:'go',disabled:true,onclick:()=>{const t=said;if(!t)return;$('dlg').close();guard(async()=>{await spoken(t);if(cfg.voz!='off'&&TTS&&lastPaint?.[1].search)await talk()})()}},el('span',{textContent:'Buscar'}),ic('arrow'));
  const wipe=el('button',{type:'button',disabled:true,textContent:'Borrar',onclick:()=>{said='';listen()}});
  const out_=el("select",{onchange:()=>{cfg.voz=out_.value;saveCfg()}}),fill=()=>{const l=voices();out_.replaceChildren(new Option("No leer nada","off"),...(l.length?[]:[new Option("Voz del dispositivo","")]),...l.map(v=>new Option(v.name.replace(/ - Spanish.*/,"")+(v.localService?"":" (por internet)"),v.name)));out_.value=cfg.voz=="off"?"off":(l.find(v=>v.name==cfg.voz)||l[0])?.name||""};fill();if(TTS)TTS.onvoiceschanged=()=>{if(out_.isConnected)fill()};
  pick_.onchange=()=>{cfg.mic=pick_.value;saveCfg();release();listen()};
  const vel_=el('select',{onchange:()=>setRate(+vel_.value)},...RATES.map(r=>new Option(r==1?'Normal':rateText(r),r)));vel_.value=rate_();
  dialog('Búsqueda por voz',[dot,DROID?null:el('span',{className:'bar',title:'Nivel de sonido'},bar),big,hint,el('div',{className:'vbtn'},wipe,again,send),para('Habla sin prisa: no se busca nada hasta que pulses Buscar.'),DROID?null:el('label',{},'Micrófono',pick_),...(TTS?[el('label',{},'Voz que lee el resumen al terminar',out_),el('label',{},'Velocidad de la voz',vel_)]:[]),para('Prueba con «goteras», «garajes de 2024» o «presupuesto ascensor». El navegador envía el audio a su servicio de voz (en Chrome, el de Google) para convertirlo en texto.')],'Cancelar');
  $('dlg').addEventListener('close',()=>{off=true;quiet_();release()},{once:true});await listen();
}

/* ---------- Correo de la cuenta de la comunidad (Gmail) ---------- */
/* El correo no se guarda en el dispositivo: se lee de Gmail cada vez y solo queda en memoria mientras la app está abierta.
   Lo único que se guarda es la agenda: nombre y dirección de la gente a la que se ha escrito, para sugerirla */
const MBOX=[['INBOX','Recibidos','inbox'],['VIP','Preferentes','users'],['SENT','Enviados','send'],['ARCH','Archivados','box'],['DRAFT','Borradores','edit'],['STARRED','Destacados','star'],['ALL','Todos','mail'],['SPAM','Spam','shield'],['TRASH','Papelera','trash']];
let mbox='INBOX',mq='',mcache=new Map(),msel=new Map(),mnum=0,W=null,mimg=new Set(),mgoal=null;
const mailReset=()=>{mcache.clear();msel.clear();mnum=0;W=null;mimg.clear();mbox='INBOX';mq='';agenda_=null;vip=[];vipAt=0;vipRun=null;mailFace()};
const mbtn=(icon,text,fn,cls='')=>el('button',{type:'button',className:'mb '+cls,title:text,onclick:guard(fn)},ic(icon),el('span',{textContent:text}));
async function gm(path,body,method){
  const o=body||method?{method:method||'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body||{})}:{};
  return gmTry(()=>api(GM+path,o));
}
async function gmTry(fn){
  // Cuando no hay nada que contar (una carpeta vacía, por ejemplo), Gmail responde 204, sin contenido
  try{const r=await fn();return r.status==204?{}:await r.json().catch(()=>null)||{}}
  catch(e){
    if(/insufficient|scope/i.test(e.message)){mailOn=false;throw Error('falta el permiso para usar el correo. Pulsa Correo otra vez y dáselo')}
    if(/has not been used|is disabled|accessNotConfigured/i.test(e.message))throw Error('falta activar Gmail en el proyecto de Google de la aplicación');
    throw e;
  }
}
// Correos sin leer, en el botón del menú y en la barra de abajo
async function mailCount(){
  if(!mailOn||!root||!valid()||!navigator.onLine)return;
  try{mnum=(await gm('labels/INBOX')).threadsUnread||0;mailFace()}catch(e){}
}
function mailFace(){document.querySelectorAll('.mnum').forEach(b=>{b.textContent=mnum>99?'99+':mnum;b.hidden=!mnum;b.title=count(mnum,'correo sin leer','correos sin leer')})}
setInterval(()=>{if(!document.hidden)mailCount()},18e4);

/* --- Leer el formato de los mensajes --- */
const b64in=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
const word_=s=>(s||'').replace(/(=\?[^?]+\?[bq]\?[^?]*\?=)\s+(?==\?)/gi,'$1').replace(/=\?([^?*]+)[^?]*\?([bq])\?([^?]*)\?=/gi,(m,c,k,t)=>{try{return new TextDecoder(c).decode(/b/i.test(k)?b64in(t):Uint8Array.from(t.replace(/_/g,' ').replace(/=([0-9a-f]{2})/gi,(x,h)=>String.fromCharCode(parseInt(h,16))),c=>c.charCodeAt(0)))}catch(e){return m}});
const headOf=(m,n)=>word_(m.payload?.headers?.find(h=>h.name.toLowerCase()==n)?.value||'');
const MAILRE=/^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;".]+$/;
function people(s){
  const out=[];let q=false,cur='';
  for(const c of(s||'')+','){if(c=='"')q=!q;if(c==','&&!q){const m=cur.match(/^(.*?)<([^<>]+)>\s*$/),e=(m?m[2]:cur).trim(),n=m?m[1].trim().replace(/^"|"$/g,'').replace(/\\(.)/g,'$1').trim():'';if(e.includes('@'))out.push({n:n==e?'':n,e});cur=''}else cur+=c}
  return out;
}
const nameOf=p=>p.n||p.e.split('@')[0],mine_=e=>fold(e)==fold(me?.user?.emailAddress||cfg.email||'');
const plainOf=h=>{const d=new DOMParser().parseFromString(h,'text/html');d.querySelectorAll('style,script,title').forEach(x=>x.remove());d.querySelectorAll('br').forEach(x=>x.replaceWith('\n'));d.querySelectorAll('p,div,tr,li,h1,h2,h3,h4,blockquote').forEach(x=>x.append('\n'));return d.body.textContent.replace(/[ \t\u00a0]+/g,' ').replace(/ *\n */g,'\n').replace(/\n{3,}/g,'\n\n').trim()};
function parts(m){
  const r={text:'',html:'',files:[]},walk=p=>{
    if(!p)return;const t=(p.mimeType||'').toLowerCase(),h=n=>p.headers?.find(x=>x.name.toLowerCase()==n)?.value||'',cid=h('content-id').replace(/^<|>$/g,'');
    if(p.parts)return p.parts.forEach(walk);
    if(p.filename||p.body?.attachmentId)return r.files.push({id:p.body?.attachmentId,data:p.body?.data,name:word_(p.filename)||(t.startsWith('image/')?'imagen.'+t.slice(6):t=='message/rfc822'?'mensaje.eml':'adjunto'),type:t,size:p.body?.size||0,cid,inl:!!cid&&!/^attachment/i.test(h('content-disposition'))});
    if(!p.body?.data)return;const s=decode(b64in(p.body.data));
    if(t=='text/html')r.html+=s;else if(t=='text/plain')r.text+=(r.text?'\n':'')+s;
  };walk(m.payload);
  // Las imágenes que el texto no nombra se enseñan como adjuntos normales
  r.files.forEach(f=>{if(f.inl&&!r.html.includes('cid:'+f.cid))f.inl=false});return r;
}
async function attBytes(m,a){return b64in(a.data||(await gm(`messages/${m.id}/attachments/${a.id}`)).data)}
const attFile=async(m,a)=>{const t=mimeOf({name:a.name,mimeType:a.type})||a.type;return new File([await attBytes(m,a)],a.name,{type:/octet-stream/.test(a.type)?t:a.type,lastModified:+m.internalDate||Date.now()})};
const mday=(ms,long)=>{const d=new Date(+ms),n=new Date();return long?d.toLocaleString('es',{day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit'}):d.toDateString()==n.toDateString()?d.toLocaleTimeString('es',{hour:'2-digit',minute:'2-digit'}):d.toLocaleDateString('es',d.getFullYear()==n.getFullYear()?{day:'numeric',month:'short'}:{day:'2-digit',month:'2-digit',year:'2-digit'})};

/* --- Agenda: gente a la que se ha escrito. Sale de «Enviados», así que es la misma en todos los dispositivos --- */
let agenda_=null,agendaRun=null;
function agenda(){
  if(!agenda_)try{const a=JSON.parse(localStorage.agenda||'null');agenda_=a?.who==cfg.email?a:null}catch(e){}
  return agenda_||(agenda_={who:cfg.email,l:{},no:[],at:0});
}
const agendaSave=()=>{try{localStorage.agenda=JSON.stringify(agenda())}catch(e){}};
function meet(l,when,sent){
  const a=agenda();for(const p of l){const k=p.e.toLowerCase();if(!MAILRE.test(k)||mine_(k)||a.no.includes(k)||!sent&&/no-?reply|no-?responder|notification|mailer-daemon/i.test(k))continue;
    const x=a.l[k]||(a.l[k]={e:p.e,n:'',s:0,t:0});if(p.n)x.n=p.n;if(+when>x.t){x.t=+when;if(sent)x.s++}}
}
function agendaFill(){
  return agendaRun||(agendaRun=(async()=>{
    const a=agenda();if(Date.now()-a.at<36e5)return;
    const l=(await gm('messages?labelIds=SENT&maxResults=100&fields=messages(id)')).messages||[];let i=0;
    await Promise.all(Array.from({length:4},async()=>{while(i<l.length){const m=await gm(`messages/${l[i++].id}?format=metadata&metadataHeaders=To&metadataHeaders=Cc&fields=internalDate,payload/headers`);if(a==agenda_)meet([...people(headOf(m,'to')),...people(headOf(m,'cc'))],m.internalDate,true)}}));
    if(a==agenda_){a.at=Date.now();agendaSave()}
  })().catch(()=>{}).finally(()=>{agendaRun=null}));
}
function suggest(t,skip){
  const w=fold(t).split(/\s+/).filter(Boolean);
  return Object.values(agenda().l).filter(p=>!skip.has(p.e.toLowerCase())&&w.every(x=>fold(p.n+' '+p.e).includes(x))).sort((a,b)=>(b.s>0)-(a.s>0)||b.s-a.s||b.t-a.t).slice(0,6);
}

/* --- Entrar y lista de correos --- */
function needMail(){
  const n=begin('mail',mail);crumbs('Correo');shown=[];lastPaint=null;$('cols').hidden=true;$('list').replaceChildren();counts();
  blank('mail','Para leer y enviar el correo de la comunidad desde aquí, Google tiene que darte permiso una sola vez. Entra con '+(cfg.email||'la cuenta de la comunidad')+' y marca todas las casillas.',el('button',{className:'pri',textContent:'Dar permiso',onclick:guard(()=>login(false,true))}));
  return n;
}
// «Preferentes» no está en la fila de carpetas: se abre desde el menú lateral
const mailGo=()=>{if(mbox=='VIP'){mbox='INBOX';mq=''}return mail()},vipGo=()=>{mbox='VIP';mq='';return mail()};
async function mail(){
  online();if(!mailOn)return needMail();
  const at_=mbox,n=begin('mail',()=>{mbox=at_;return mail()});crumbs(mbox=='VIP'&&!mq?'Correos preferentes':inArch()&&!mq?'Archivados › '+mname():'Correo');loading();shown=[];lastPaint=null;msel.clear();counts();
  const q=el('input',{type:'search',value:mq,placeholder:'Buscar en el correo',ariaLabel:'Buscar en el correo',enterKeyHint:'search'});
  q.onkeydown=e=>{e.stopPropagation();if(e.key=='Enter'&&!e.isComposing){mq=q.value.trim();if(!PC)q.blur();guard(mail)()}};q.onsearch=()=>{if(!q.value&&mq){mq='';guard(mail)()}};
  let wipe_=null;const tabs=el('div',{className:'mtabs'},...MBOX.filter(b=>b[0]!='VIP').map(([k,t,i])=>el('button',{type:'button',className:(k==mbox||k=='ARCH'&&inArch())&&!mq?'on':'',onclick:()=>{mbox=k;mq='';guard(mail)()}},ic(i),el('span',{textContent:t}))));
  $('extra').replaceChildren(el('div',{className:'mtop'},mbtn('edit',W?'Seguir escribiendo':'Redactar',()=>W?write():compose(),'pri'),q,ib('refresh','Actualizar',mail)),tabs,mbox=='TRASH'&&!mq?el('div',{className:'mbin'},el('span',{textContent:'Gmail borra solo, para siempre, lo que lleva 30 días aquí.'}),wipe_=mbtn('trash','Vaciar papelera',mwipe)):'');if(wipe_)wipe_.hidden=true;
  tabs.querySelector('.on')?.scrollIntoView({inline:'center',block:'nearest'});
  if(!mailChecked){const p=await gm('profile');if(n!=seq)return;if(!mine_(p.emailAddress)){dropToken();mailOn=false;throw Error('has entrado en Google con otra cuenta ('+p.emailAddress+'). Pulsa Conectar y elige '+cfg.email)}mailChecked=true}
  if(mbox=='ARCH'&&!mq)return mfolders(n);
  const vips=vipLoad();if(mbox=='VIP'&&!mq){await vips;if(n!=seq)return;if(!vip.length){$('list').replaceChildren();return blank('users','Pon aquí a las personas o empresas que más te importan. Sus correos saldrán resaltados en Recibidos y todos juntos aquí.',el('button',{className:'pri',textContent:'Crear la lista',onclick:guard(vipEdit)}))}}
  const r=await mpage('');await vips.catch(()=>{});if(n!=seq)return;
  if(mbox[1]==':'&&!mq)$('extra').append(el('div',{className:'mbin'},el('span',{textContent:'Carpeta «'+mname()+'»'}),mbtn('trash','Borrar carpeta',foldWipe)));
  if(mbox=='VIP'&&!mq)$('extra').append(el('div',{className:'mbin'},el('span',{textContent:count(vip.length,'remitente','remitentes')+' en la lista, igual en todos los aparatos.'}),mbtn('edit','Ver y editar lista',vipEdit)));
  $('list').replaceChildren();if(r.l.length)say('');else blank('mail',mq?'Ningún correo coincide.':'No hay nada en '+mname()+'.');
  if(wipe_)wipe_.hidden=!r.l.length;mlines(r,n);mailCount();agendaFill();
}
async function mpage(page){
  const p=new URLSearchParams({maxResults:25}),want=mq||(mbox=='VIP'?vipQ():mbox=='NOLAB'?NOLABQ:'');if(page)p.set('pageToken',page);
  if(mbox=='DRAFT'&&!mq){
    const d=await gm('drafts?'+p),l=d.drafts||[];
    return{next:d.nextPageToken,l:await pool_(l,async x=>({id:x.message.threadId,draft:x.id,m:[await gm(`messages/${x.message.id}?${MMETA}&fields=${MF}`)]}))};
  }
  if(want)p.set('q',want);else if(mbox!='ALL')p.set('labelIds',mbox.replace(/^L:/,''));
  if(!mq&&/SPAM|TRASH/.test(mbox))p.set('includeSpamTrash',true);
  const p2=new URLSearchParams(p);p2.set('q',(want+' has:attachment').trim());
  const[d,c]=await Promise.all([gm('threads?'+p),page?null:gm('threads?'+p2).catch(()=>null)]),clip_=new Set((c?.threads||[]).map(t=>t.id));
  return{next:d.nextPageToken,l:await pool_(d.threads||[],async t=>{
    const old=mcache.get(t.id);if(old&&old.h==t.historyId)return old;
    const x=await gm(`threads/${t.id}?${MMETA}&fields=id,historyId,messages(${MF})`),y={id:t.id,h:t.historyId,m:x.messages||[],clip:clip_.has(t.id)};
    mcache.set(t.id,y);if(mcache.size>300)mcache.delete(mcache.keys().next().value);return y;
  })};
}
const MMETA='format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Cc&metadataHeaders=Subject',MF='id,threadId,labelIds,snippet,internalDate,payload/headers';
// Varias peticiones a la vez, sin pasarse del ritmo que admite Gmail, y en el mismo orden
async function pool_(l,fn){const out=[];let i=0;await Promise.all(Array.from({length:6},async()=>{while(i<l.length){const k=i++;out[k]=await fn(l[k])}}));return out}
const has_=(t,k)=>t.m.some(m=>m.labelIds?.includes(k));
function mlines(r,n){
  const box=document.createDocumentFragment();
  for(const t of r.l){
    const m=t.m,last=m[m.length-1];if(!last)continue;
    const out=mbox=='SENT'||mbox=='DRAFT',from=m.filter(x=>!x.labelIds?.includes('DRAFT')).flatMap(x=>people(headOf(x,'from')));if(!out)meet(from,last.internalDate);
    const who=out?'Para: '+(people(headOf(last,'to')).map(nameOf).join(', ')||'(sin destinatario)'):[...new Set(from.map(p=>mine_(p.e)?'yo':nameOf(p)))].slice(-3).join(', ')||'Borrador';
    const un=has_(t,'UNREAD'),box_=el('input',{type:'checkbox',ariaLabel:'Marcar este correo'}),star_=ib('star',has_(t,'STARRED')?'Quitar de destacados':'Destacar',async()=>{const on=!has_(t,'STARRED');await gm(`messages/${last.id}/modify`,on?{addLabelIds:['STARRED']}:{removeLabelIds:['STARRED']});if(!on)for(const x of m)if(x!=last&&x.labelIds?.includes('STARRED'))await gm(`messages/${x.id}/modify`,{removeLabelIds:['STARRED']});for(const x of m)x.labelIds=(x.labelIds||[]).filter(k=>k!='STARRED');if(on)last.labelIds.push('STARRED');star_.classList.toggle('on',on)});
    star_.classList.add('mstar');star_.classList.toggle('on',has_(t,'STARRED'));
    const fav=!out&&from.some(p=>vipOf(p.e)),li=el('li',{className:'ml'+(un?' new':'')+(fav&&(mbox!='VIP'||mq)?' vip':'')},box_,el('button',{type:'button',className:'mo',onclick:guard(()=>t.draft?openDraft(t.draft):readMail(t.id))},
      el('span',{className:'mw'},el('b',{textContent:who}),fav&&(mbox!='VIP'||mq)?el('i',{className:'vtag',textContent:'Preferente'}):null,m.length>1?el('small',{textContent:m.length}):null,t.clip?ic('clip'):null,el('time',{textContent:mday(last.internalDate)})),
      el('span',{className:'ms',textContent:headOf(m[0],'subject')||'(sin asunto)'}),el('span',{className:'mp',textContent:plainOf(last.snippet||'')})),t.draft?null:star_);
    box_.onchange=()=>{box_.checked?msel.set(t.draft||t.id,t):msel.delete(t.draft||t.id);li.classList.toggle('on',box_.checked);mbar()};t.un=()=>{box_.checked=false;li.classList.remove('on')};
    box.append(li);
  }
  $('list').append(box);
  if(r.next){const li=el('li',{className:'head'},el('button',{textContent:'Ver más correos',onclick:guard(async e=>{const b=e.currentTarget;b.disabled=true;try{const x=await mpage(r.next);if(n!=seq)return;li.remove();mlines(x,n)}finally{b.disabled=false}})}));$('list').append(li)}
}
function mbar(){
  const b=$('selbar'),l=[...msel.values()];b.hidden=!l.length;$('bar').hidden=!!l.length;if(!l.length)return b.replaceChildren();
  const add=(icon,text,fn)=>el('button',{title:text,onclick:guard(fn)},ic(icon),text),ids=l.map(t=>t.id),un=l.some(t=>has_(t,'UNREAD'));
  b.replaceChildren(ib('close','Quitar selección',()=>{l.forEach(t=>t.un());msel.clear();mbar()}),el('strong',{textContent:count(l.length,'marcado','marcados')}),
    ...(l[0].draft?[add('trash',mdel(l.length),()=>mtrash(l.map(t=>t.m[0].id),'messages'))]:[...mplace(ids),add(un?'check':'mail',un?'Marcar leído':'Marcar no leído',()=>un?mmod(ids,[],['UNREAD'],'leído','leídos'):mmod(ids,['UNREAD'],[],'sin leer','sin leer')),...(mbox=='SENT'||!vipNew(l).length?[]:[add('users','A Preferentes',async()=>{await vipSet(vipNew(l),[]);await mail()})])].map(x=>x.k?add(x.i,x.k,x.f):x)));
}
const mdel=n=>n>1?'Borrar correos':'Borrar correo';
// Acciones según la carpeta en la que se está
const mplace=ids=>mbox=='TRASH'&&!mq?[{i:'undo',k:'Recuperar',f:()=>mmany(ids,'Recuperando',id=>gm(`threads/${id}/untrash`,{}),'recuperado','recuperados')}]:mbox=='SPAM'&&!mq?[{i:'inbox',k:'No es spam',f:()=>mmod(ids,['INBOX'],['SPAM'],'en Recibidos','en Recibidos')},{i:'trash',k:mdel(ids.length),f:()=>mtrash(ids)}]:
  [...(/^(INBOX|VIP|NOLAB)$/.test(mbox)||mq?[{i:'box',k:mbox=='NOLAB'&&!mq?'Guardar en carpeta':'Archivar',f:()=>marchive(ids)}]:mbox[1]==':'?[{i:'folder',k:'Cambiar de carpeta',f:()=>marchive(ids)}]:[]),...(!mq&&(mbox=='ALL'||inArch())?[{i:'inbox',k:'A Recibidos',f:()=>mmod(ids,['INBOX'],mbox[1]==':'?[mbox.slice(2)]:[],'en Recibidos','en Recibidos')}]:[]),{i:'trash',k:mdel(ids.length),f:()=>mtrash(ids)}];
const mback=()=>mode=='read'&&pos>0?step(-1):mail();
async function mmany(ids,title,fn,one,many,undo){
  const r=await run(title,ids.map(id=>({id,name:'correo'})),x=>fn(x.id),3);await mback();
  report(r,count(r.ok.length,'correo '+one,'correos '+many),undo&&(async()=>{for(const[x]of r.ok)await undo(x.id);if(mode=='mail')await mail();toast('Deshecho')}));
}
const mmod=(ids,add,del,one,many)=>{const f=(a,d)=>id=>gm(`threads/${id}/modify`,{addLabelIds:a,removeLabelIds:d});return mmany(ids,'Cambiando',f(add,del),one,many,f(del,add))};
const mtrash=(ids,kind='threads')=>mmany(ids,'Enviando a la papelera',id=>gm(`${kind}/${id}/trash`,{}),'en la papelera','en la papelera',id=>gm(`${kind}/${id}/untrash`,{}));

/* --- Preferentes: remitentes que se resaltan y se ven juntos. La lista va en un archivo de Mi unidad, así que es la misma en todos los aparatos --- */
const VIPF='Teixugueiras_Drive - correos preferentes.txt',VIPRE=/^@[^\s@{}()]+\.[^\s@{}().]+$/,ANYONE=/^@(gmail|googlemail|hotmail|outlook|live|msn|yahoo|ymail|icloud|me|movistar|terra)\./i;
let vip=[],vipId='',vipAt=0,vipRun=null;
const vipKey=s=>(s||'').trim().toLowerCase(),vipOk=s=>VIPRE.test(s)||MAILRE.test(s)&&!/[{}()]/.test(s);
const vipOf=e=>{e=vipKey(e);return!!e&&!mine_(e)&&vip.some(v=>v.e[0]=='@'?e.endsWith(v.e):v.e==e)};
const vipQ=()=>'{'+vip.map(v=>'from:'+v.e).join(' ')+'}';
const vipNew=l=>{const r=new Map();for(const t of l)for(const m of t.m||[t]){const p=people(headOf(m,'from'))[0];if(p&&vipOk(vipKey(p.e))&&!mine_(p.e)&&!vipOf(p.e))r.set(vipKey(p.e),{e:vipKey(p.e),n:p.n})}return[...r.values()]};
async function vipRead(){
  const f=(await query(`name='${VIPF}' and 'root' in parents and trashed=false`,{orderBy:'createdTime'}))[0];
  if(!f)return{id:'',l:[]};
  const t=await(await api(`${API}/${f.id}?alt=media&supportsAllDrives=true`)).text(),l=[];
  // Una línea por remitente: «Nombre <correo>» o «@empresa.es». Así también se entiende si se abre el archivo
  for(const x of t.split(/\r?\n/)){const m=x.match(/^(.*?)<([^<>]+)>\s*$/),e=vipKey(m?m[2]:x);if(vipOk(e)&&!l.some(v=>v.e==e))l.push({e,n:m?m[1].trim():''})}
  return{id:f.id,l};
}
function vipLoad(now){
  if(!now&&vipAt&&Date.now()-vipAt<12e4)return Promise.resolve();
  return vipRun||(vipRun=(async()=>{try{const r=await vipRead();vip=r.l;vipId=r.id;vipAt=Date.now()}finally{vipRun=null}})());
}
// Se parte siempre de lo que hay guardado, por si otra persona la ha cambiado mientras tanto
async function vipSet(add,del){
  if(!add.length&&!del.length)return;
  const fresh_=add.every(p=>!vip.some(v=>v.e==p.e));const r=await run('Guardando la lista',[{name:'Preferentes'}],async()=>{
    const c=await vipRead(),l=c.l.filter(v=>!del.includes(v.e));for(const p of add){const v=l.find(v=>v.e==p.e);if(v)v.n=p.n;else l.push(p)}
    if(l.length>100)throw Error('en la lista caben 100 remitentes como mucho');
    const txt='Correos preferentes de Teixugueiras_Drive. Un remitente por línea.\n'+l.map(v=>v.n?v.n.replace(/[<>\r\n]/g,' ').trim()+' <'+v.e+'>':v.e).join('\n')+'\n';
    await sendFile(new File([txt],VIPF,{type:'text/plain',lastModified:Date.now()}),'root',c.id||undefined);vip=l;vipAt=Date.now();
  });
  if(r.bad.length)throw r.bad[0][1];
  toast(add.length&&!del.length&&fresh_?count(add.length,'remitente añadido','remitentes añadidos')+' a Preferentes':del.length&&!add.length?count(del.length,'remitente quitado','remitentes quitados')+' de Preferentes':'Lista de Preferentes guardada');
}
function vipLine(l){
  const box=el('div',{className:'vline'}),draw=()=>{
    const m=[...l].reverse().find(x=>{const p=people(headOf(x,'from'))[0];return p&&!mine_(p.e)&&vipOk(vipKey(p.e))});if(!m)return box.replaceChildren();
    const p=people(headOf(m,'from'))[0],e=vipKey(p.e),own=vip.some(v=>v.e==e),on=vipOf(e);
    box.replaceChildren(on?el('i',{className:'vtag',textContent:'Preferente'}):'',on&&!own?el('small',{textContent:'por su empresa'}):mbtn(own?'close':'users',own?'Quitar de Preferentes':'Añadir a Preferentes',async()=>{if(own){const d=await vipGone(vip.filter(v=>v.e!=e));if(!d)return;await vipSet([],[e]);await foldDel(d);const in_=d.some(x=>'L:'+x.id==mbox);if(in_)mbox='ARCH';if(mode=='read'&&(in_||d.some(x=>x.ids.length)))return mback()}else await vipSet([{e,n:p.n}],[]);draw()}));
  };draw();return box;
}
async function vipEdit(){
  online();await vipLoad(true);
  const l=vip.map(v=>({...v})),old=vip.map(v=>v.e),rows=el('div',{className:'vrows'}),sug=el('div',{className:'msug',hidden:true}),err=el('p',{className:'verr',hidden:true}),now_=el('div',{}),liv=sayLive(now_,()=>voz);err.setAttribute('role','alert');
  const inp=el('input',{type:'text',inputMode:'email',autocomplete:'off',spellcheck:false,placeholder:'Nombre, correo o @empresa.es',ariaLabel:'Añadir un remitente'});inp.setAttribute('autocapitalize','none');
  const fail=t=>{err.textContent=t||'';err.hidden=!t;return!t};
  const nameMic=i=>{const f=i.querySelector('.vname'),b=micBtn('Decir el nombre',t=>{f.value=t.trim().replace(/[.,;]+$/,'').replace(/^./,c=>c.toUpperCase()).slice(0,100);f.dispatchEvent(new Event('input'))});if(b){const s=el('span',{className:'vn'});f.before(s);s.append(f,b)}return i};
  const draw=()=>{if(dict_&&rows.contains(dict_.b))dict_.stop();rows.replaceChildren(...(l.length?l.map((v,i)=>nameMic(el('div',{className:'r'},el('span',{},el('b',{className:'vmail',textContent:v.e+(v.e[0]=='@'?' (todos los de esa empresa)':'')}),el('small',{textContent:'Nombre y carpeta:'}),el('input',{type:'text',className:'vname',value:v.n||'',maxLength:100,autocomplete:'off',placeholder:'Pon un nombre',ariaLabel:'Nombre y carpeta de '+v.e,oninput:e=>{v.n=e.target.value.replace(/[<>]/g,'')},onkeydown:e=>{e.stopPropagation();if(e.key=='Enter')e.preventDefault()}}),v.q?sayPick(v,(e,k,x)=>{voz.chose(v,k,x);v.e=vipKey(e);draw()},()=>{voz.okay(v);delete v.q;draw()}):null),ib('close','Quitar '+(v.n||v.e),()=>{voz.hand();l.splice(i,1);draw()})))):[para('Todavía no hay nadie.')]))};
  const put=p=>{if(!l.some(v=>v.e==p.e))l.unshift(p);inp.value='';liv();fail();hints();draw();rows.querySelector('.vname')?.focus()};
  // Se pueden pegar varias direcciones de golpe
  const commit=()=>{
    const t=inp.value.trim();if(!t)return fail();
    const named=people(t.replace(/[;\n]/g,',')),w=t.split(/[\s,;<>"()]+/).filter(x=>x.includes('@')).map(vipKey);
    if(!w.length||!w.every(vipOk))return fail('Esa dirección no está completa. Ejemplos: ana@correo.es o @empresa.es');
    if(w.some(e=>ANYONE.test(e)))return fail('Ahí tiene correo mucha gente distinta: pon la dirección completa.');
    for(const e of w)put({e,n:named.find(p=>vipKey(p.e)==e)?.n||agenda().l[e]?.n||''});return true;
  };
  const hints=()=>{const s=inp.value.trim()?suggest(inp.value,new Set(l.map(v=>v.e))).slice(0,4):[];sug.hidden=!s.length;sug.replaceChildren(...s.map(p=>el('div',{},el('button',{type:'button',className:'mpick',onclick:()=>{voz.hand();put({e:vipKey(p.e),n:p.n});inp.focus()}},el('b',{textContent:p.n||p.e}),p.n?el('small',{textContent:p.e}):null))))};
  const voz=sayMails({get:()=>[...l].reverse(),
    pick(x){if(x.includes('@')){const e=vipKey(x);return vipOk(e)&&!ANYONE.test(e)?{e,n:agenda().l[e]?.n||''}:null}const s=suggest(x,new Set());return s.length==1?{e:vipKey(s[0].e),n:s[0].n}:null},
    set(items,tail,bad,end,q){liv(q);l.splice(0,l.length,...[...items].reverse());inp.value=tail;hints();draw();fail(bad?'No he podido añadir «'+bad+'». Repítelo o escríbelo.':'')}});
  const mic=micBtn('Decir las direcciones',voz.put);$('dlg').addEventListener('close',()=>{if(dict_&&$('dlg').contains(dict_.b))dict_.stop()},{once:true});
  inp.oninput=()=>{voz.hand();liv();fail();hints()};inp.onkeydown=e=>{e.stopPropagation();if(e.key=='Enter'&&!e.isComposing){e.preventDefault();commit()}};
  draw();dialog('Correos preferentes',[para('Ponle a cada uno el nombre que quieras: así se llamará su carpeta en «Archivados». Si quitas a alguien con ✕, se borra su carpeta y sus correos van a la papelera (avisa antes).'),el('div',{className:'vadd'},inp,mic||'',el('button',{type:'button',textContent:'Añadir',onclick:commit}),mic?el('small',{className:'msay',textContent:SAYHELP+' No cambia nada hasta pulsar «Guardar la lista».'}):''),err,sug,now_,rows,
    el('button',{type:'button',className:'pri',textContent:'Guardar la lista',onclick:guard(async()=>{if(!commit())return;l.forEach(v=>{delete v.q;v.n=v.n.replace(/\s+/g,' ').trim()});$('dlg').close();const was=vip.map(v=>({...v})),d=await vipGone(l);if(!d)return toast('No se ha cambiado nada');
      await vipSet(l.filter(v=>was.find(x=>x.e==v.e)?.n!==v.n),old.filter(e=>!l.some(v=>v.e==e)));await vipFolds(l,was);await foldDel(d);if(mbox[1]==':'&&d.some(x=>'L:'+x.id==mbox))mbox='ARCH';if(mode=='mail')await mail()})})],'Cancelar');
}

/* --- Archivados: cada correo va a una carpeta con el nombre del remitente. Son etiquetas de Gmail «Archivados/nombre», así que también se ven allí --- */
const ARCHV='Archivados',NOLABQ='has:nouserlabels -in:inbox -in:sent -in:drafts -in:chats',mlab=new Map();
const inArch=()=>mbox=='NOLAB'||mbox.startsWith('L:'),mname=()=>mbox=='NOLAB'?'Sin carpeta':mbox.startsWith('L:')?mlab.get(mbox.slice(2))||ARCHV:MBOX.find(b=>b[0]==mbox)[1];
// «info», «administracion»… los usan muchas empresas: en esos se añade cuál
const COMMON_=/^(info|admin|administracion|administrador|contacto|contact|correo|mail|email|hola|ventas|comercial|facturacion|facturas|clientes|soporte|support|atencion.*|servicios?|oficina|gestion|no-?reply|no-?responder|notificaciones|notifications?)$/;
const folderOf=e=>{const[a,b]=vipKey(e).split('@'),n=(COMMON_.test(fold(a))&&b?a+' ('+b+')':a||'').replace(/\//g,'-').slice(0,120);return n||'Otros'};
async function mlabels(){const l=((await gm('labels')).labels||[]).filter(x=>x.name.toLowerCase().startsWith(ARCHV.toLowerCase()+'/')).map(x=>({id:x.id,n:x.name.slice(ARCHV.length+1)}));l.forEach(x=>mlab.set(x.id,x.n));return l}
// Gmail no admite una etiqueta llamada solo «Archivados» (es un nombre reservado), pero sí «Archivados/nombre», sin crear la de arriba
const foldName=s=>s.replace(/[\/\\]/g,'-').replace(/\s+/g,' ').trim().slice(0,100);
const sameN=(a,b)=>a.toLowerCase()==b.toLowerCase();
async function foldMake(n){
  try{const x=await gm('labels',{name:ARCHV+'/'+n,labelListVisibility:'labelShow',messageListVisibility:'show'});mlab.set(x.id,n);return{id:x.id,n}}
  catch(e){if(/exist|conflict/i.test(e.message))return(await mlabels()).find(x=>sameN(x.n,n));if(/invalid label/i.test(e.message))throw Error('Gmail no admite la carpeta «'+n+'». Prueba con otro nombre');throw e}
}
/* Carpeta de cada preferente: la de su nombre o, si no tiene, la de su correo */
const vipFold=v=>foldName(v.n||'')||(v.e[0]=='@'?'':folderOf(v.e));
// Al guardar la lista: crea las carpetas de los que tienen nombre. Si alguien cambia de nombre, su carpeta también, con lo que tenga dentro
async function vipFolds(l,was){
  const all=await mlabels(),has=n=>all.find(x=>sameN(x.n,n));
  for(const v of l){
    const n=foldName(v.n||'');if(!n||has(n))continue;
    const o=was.find(x=>x.e==v.e),before=[o?vipFold(o):'',v.e[0]=='@'?'':folderOf(v.e)].map(x=>x&&has(x)).find(x=>x&&!l.some(y=>y.e!=v.e&&sameN(vipFold(y),x.n)));
    if(before){await gm('labels/'+before.id,{name:ARCHV+'/'+n},'PATCH');before.n=n;mlab.set(before.id,n)}else{const x=await foldMake(n);if(x)all.push(x)}
  }
}
const foldIds=async f=>{const ids=[];let page='';do{const r=await gm('messages?maxResults=500&fields=nextPageToken,messages(id)&labelIds='+encodeURIComponent(f.id)+(page?'&pageToken='+encodeURIComponent(page):''));ids.push(...(r.messages||[]).map(m=>m.id));page=r.nextPageToken}while(page);return ids};
// Carpetas que se quedan sin dueño si la lista pasa a ser «stay». Antes de borrar correos pregunta siempre; null si se cancela
async function vipGone(stay){
  const gone=vip.filter(v=>!stay.some(x=>x.e==v.e)).map(vipFold).filter(n=>n&&!stay.some(x=>sameN(vipFold(x),n)));if(!gone.length)return[];
  const f=(await mlabels()).filter(x=>gone.some(n=>sameN(n,x.n)));for(const x of f)x.ids=await foldIds(x);
  const n=f.reduce((s,x)=>s+x.ids.length,0);if(!n)return f;
  const a=await ask(f.length>1?'¿Borrar también sus carpetas?':'¿Borrar también su carpeta?',f.map(x=>'«'+x.n+'»: '+count(x.ids.length,'correo','correos')).join('. ')+'. Irán a la papelera, y Gmail los borra del todo a los 30 días. El buzón es de todos: desaparecen también para los demás.',[['Borrar carpeta y correos','all'],['Quitar de la lista y conservar la carpeta','keep']]);
  return a=='all'?f:a?[]:null;
}
async function foldDel(f){
  if(!f.length)return;const ids=f.flatMap(x=>x.ids);
  if(ids.length){const r=await run('Enviando a la papelera',ids.map(id=>({id,name:'correo'})),x=>gm(`messages/${x.id}/trash`,{}),3);if(r.bad.length||r.stopped)throw Error('no se han podido borrar todos los correos, así que la carpeta se queda')}
  for(const x of f){await gm('labels/'+x.id,null,'DELETE');mlab.delete(x.id)}
  toast((f.length>1?'Carpetas borradas':'Carpeta «'+f[0].n+'» borrada')+(ids.length?'. '+count(ids.length,'correo en la papelera','correos en la papelera'):''));
}
async function foldWipe(){
  online();const x={id:mbox.slice(2),n:mname()};x.ids=await foldIds(x);
  if(x.ids.length&&!await ask('¿Borrar la carpeta «'+x.n+'»?',count(x.ids.length,'correo irá','correos irán')+' a la papelera, y Gmail los borra del todo a los 30 días. El buzón es de todos: desaparecen también para los demás.',[['Borrar carpeta y correos',true]]))return;
  await foldDel([x]);mbox='ARCH';return mail();
}
/* Pregunta la carpeta. «to» es la que toca a cada remitente: la última en la que se guardó un correo suyo o, si no hay, una con su nombre */
function mfolderAsk(l,all){
  const names=[...new Set(l.map(x=>x.to))],has=n=>all.some(x=>x.n.toLowerCase()==n.toLowerCase()),one=names.length==1;
  return new Promise(ok=>{
    const go_=n=>{ok(n);$('dlg').close()},inp=el('input',{type:'text',maxLength:100,placeholder:'Nombre de la carpeta',ariaLabel:'Nombre de la carpeta nueva',autocomplete:'off'});
    const make=()=>{const n=foldName(inp.value);if(!n)return inp.focus();go_(all.find(x=>x.n.toLowerCase()==n.toLowerCase())?.n||n)};
    inp.onkeydown=e=>{e.stopPropagation();if(e.key=='Enter'&&!e.isComposing){e.preventDefault();make()}};
    const rest=all.filter(x=>!one||x.n!=names[0]).sort((a,b)=>a.n.localeCompare(b.n,'es'));
    dialog('¿En qué carpeta lo guardo?',[
      el('button',{type:'button',className:'pri',textContent:one?(has(names[0])?'En «'+names[0]+'»':'Crear la carpeta «'+names[0]+'»'):'Cada uno en la de su remitente',onclick:()=>go_(true)}),
      rest.length?el('label',{},'O en otra carpeta'):null,
      rest.length?el('div',{className:'cmds'},...rest.map(x=>el('button',{type:'button',className:'cmd mfc',onclick:()=>go_(x.n)},ic('folder'),el('span',{textContent:x.n})))):null,
      el('label',{},'O crear una con otro nombre'),el('div',{className:'vadd'},inp,el('button',{type:'button',textContent:'Crear',onclick:make}))],'Cancelar');
    const d=$('dlg'),end=()=>{if(d.open)return;d.removeEventListener('close',end);setTimeout(()=>ok(null))};d.addEventListener('close',end);
  });
}
async function marchive(ids){
  online();
  const all=await mlabels(),isA=new Map(all.map(x=>[x.id,x.n]));
  const l=await pool_(ids,async id=>{const m=mcache.get(id)?.m||(await gm(`threads/${id}?${MMETA}&fields=messages(${MF})`))?.messages||[],p=[...m].reverse().flatMap(x=>people(headOf(x,'from'))).find(x=>!mine_(x.e));return{id,e:vipKey(p?.e),was:m.some(x=>x.labelIds?.includes('INBOX')),old:[...new Set(m.flatMap(x=>x.labelIds||[]))].filter(x=>isA.has(x))}});
  const last=new Map(await pool_([...new Set(l.map(x=>x.e))],async e=>{
    if(!e||!all.length||!vipOk(e))return[e,''];
    try{const t=(await gm('threads?maxResults=1&fields=threads(id)&q='+encodeURIComponent('from:'+e+' has:userlabels -in:inbox')))?.threads?.[0];if(!t)return[e,''];
      return[e,isA.get(((await gm(`threads/${t.id}?format=minimal&fields=messages(labelIds)`))?.messages||[]).flatMap(m=>m.labelIds||[]).find(x=>isA.has(x)))||'']}catch(x){return[e,'']}
  }));
  await vipLoad();for(const x of l){const v=vip.find(v=>v.e==x.e)||vip.find(v=>v.n&&v.e[0]=='@'&&x.e.endsWith(v.e)),named=foldName(v?.n||''),n=named||folderOf(x.e),y=n=>all.find(y=>sameN(y.n,n))?.n;x.to=named&&y(named)||last.get(x.e)||y(n)||n}
  const pick=await mfolderAsk(l,all);if(!pick)return;if(pick!==true)for(const x of l)x.to=pick;
  const find_=n=>all.find(x=>x.n.toLowerCase()==n.toLowerCase());
  for(const n of new Set(l.map(x=>x.to)))if(!find_(n)){const x=await foldMake(n);if(x)all.push(x)}
  for(const x of l){x.lab=find_(x.to)?.id;if(!x.lab)throw Error('no se ha podido crear la carpeta '+x.to);x.old=x.old.filter(o=>o!=x.lab)}
  const by=new Map(l.map(x=>[x.id,x])),one=new Set(l.map(x=>x.to)).size==1?' en la carpeta «'+l[0].to+'»':'';
  return mmany(ids,'Archivando',id=>gm(`threads/${id}/modify`,{addLabelIds:[by.get(id).lab],removeLabelIds:['INBOX',...by.get(id).old]}),'archivado'+one,'archivados'+one,id=>{const x=by.get(id);return gm(`threads/${id}/modify`,{addLabelIds:[...(x.was?['INBOX']:[]),...x.old],removeLabelIds:[x.lab]})});
}
// Lista de carpetas, con cuántos correos hay en cada una. Aquí salen también las vacías, recién creadas
async function mfolders(n){
  const much=async q=>{const r=await gm('threads?maxResults=100&fields=threads(id),nextPageToken&'+q);return[(r.threads||[]).length,r.nextPageToken?'+':'']};
  const l=(await mlabels()).sort((a,b)=>a.n.localeCompare(b.n,'es'));if(n!=seq)return;
  const[c,lost]=await Promise.all([pool_(l,x=>much('labelIds='+encodeURIComponent(x.id))),much('q='+encodeURIComponent(NOLABQ))]);if(n!=seq)return;
  const rows=[...l.map((x,i)=>['L:'+x.id,x.n,c[i]]),['NOLAB','Sin carpeta',lost]].filter(x=>x[2][0]||x[0]!='NOLAB');
  $('list').replaceChildren();if(!rows.length)return blank('box','No hay correos archivados. Al archivar uno, se guarda aquí en una carpeta con el nombre de quien lo envió.');
  say('');$('list').append(...rows.map(([k,t,[x,more]])=>el('li',{className:'mfold'},el('button',{type:'button',onclick:guard(()=>{mbox=k;deeper=true;return mail()})},ic('folder'),el('span',{textContent:t}),el('small',{textContent:!x?'Vacía':x+more+(x==1&&!more?' correo':' correos')})))));mailCount();
}

// Vaciar la papelera: lo único que borra correos para siempre. Siempre pregunta, y solo borra lo que había al preguntar
async function mwipe(){
  online();
  if(!wipeOn){if(await ask('Vaciar la papelera','Gmail pide otro permiso para borrar correos para siempre. Entra con '+cfg.email+' y acéptalo. Antes de borrar nada, te volveré a preguntar.',[['Dar permiso',true]])){mgoal=mwipe;login(false,true,true)}return}
  const ids=[];let page='';
  do{const r=await gm('messages?labelIds=TRASH&includeSpamTrash=true&maxResults=500&fields=nextPageToken,messages(id)'+(page?'&pageToken='+encodeURIComponent(page):''));ids.push(...(r.messages||[]).map(m=>m.id));page=r.nextPageToken}while(page);
  if(!ids.length){toast('La papelera ya está vacía');return mail()}
  if(!await ask('¿Borrar para siempre '+count(ids.length,'correo','correos')+'?','No se podrán recuperar. El buzón es de todos: desaparecen también para los demás.',[['Vaciar papelera',true]]))return;
  const l=[];for(let i=0;i<ids.length;i+=500)l.push({name:'correos',ids:ids.slice(i,i+500)});
  const r=await run('Vaciando la papelera',l,x=>gm('messages/batchDelete',{ids:x.ids}));mcache.clear();await mail();
  const n=r.ok.reduce((s,[x])=>s+x.ids.length,0);report(r,count(n,'correo borrado','correos borrados')+' para siempre');
}

/* --- Leer una conversación --- */
async function readMail(id){
  online();const n=begin('read',()=>readMail(id));crumbs('Correo');loading();shown=[];lastPaint=null;counts();
  const t=await gm(`threads/${id}?format=full`);if(n!=seq)return;const l=(t.messages||[]).filter(m=>!m.labelIds?.includes('DRAFT')&&(mbox=='TRASH'||!m.labelIds?.includes('TRASH')));
  if(!l.length){say('Este correo ya no está.');$('list').replaceChildren();return}
  const last=l[l.length-1],subject=headOf(l[0],'subject')||'(sin asunto)',un=l.filter(m=>m.labelIds?.includes('UNREAD')),two=others(last).length>1;
  l.forEach(m=>{const s=mine_(people(headOf(m,'from'))[0]?.e||'');meet(s?[...people(headOf(m,'to')),...people(headOf(m,'cc'))]:people(headOf(m,'from')),m.internalDate,false)});agendaSave();
  const acts=()=>[mbtn('reply','Responder',()=>answer(last,false),'pri'),...(two?[mbtn('users','Responder a todos',()=>answer(last,true))]:[]),mbtn('share','Reenviar',()=>forward(last))];
  const rest=el('button',{type:'button',className:'mb',onclick:()=>popup([...(two?[{i:'users',t:'Responder a todos',f:()=>answer(last,true)}]:[]),{i:'share',t:'Reenviar',f:()=>forward(last)},{i:'mail',t:'Marcar no leído',f:()=>mmod([id],['UNREAD'],[],'sin leer','sin leer')},mbox!='SPAM'&&{i:'shield',t:'Es spam',f:()=>mmod([id],['SPAM'],['INBOX'],'en Spam','en Spam')}],rest)},ic('menu'),el('span',{textContent:'Más'}));
  const top=el('div',{className:'mact'},acts()[0],...mplace([id]).map(x=>mbtn(x.i,x.k,x.f)),rest);
  await vipLoad().catch(()=>{});if(n!=seq)return;
  $('list').replaceChildren();say('');
  $('extra').replaceChildren(el('div',{className:'mread'},el('h2',{textContent:subject}),vipLine(l),top,...l.map(m=>mcard(m,m==last||un.includes(m))),el('div',{className:'mact end'},...acts())));$('scroll').scrollTop=0;
  if(un.length)gm(`threads/${id}/modify`,{removeLabelIds:['UNREAD']}).then(mailCount).catch(()=>{});
}
function mcard(m,open){
  const f=people(headOf(m,'from'))[0]||{n:'',e:'(desconocido)'},to=people(headOf(m,'to')),cc=people(headOf(m,'cc')),body=el('div',{className:'mbody'}),snip=el('small',{className:'mp',textContent:plainOf(m.snippet||'')});
  const head_=el('button',{type:'button',className:'mh'},el('i',{textContent:(nameOf(f)[0]||'?').toUpperCase()}),el('span',{},el('b',{textContent:mine_(f.e)?'Yo':nameOf(f)}),el('small',{textContent:f.e}),snip),el('time',{textContent:mday(m.internalDate)}));
  const c=el('section',{className:'mcard'},head_,body);let done=false;
  const show_=on=>{c.classList.toggle('open',on);snip.hidden=on;body.hidden=!on;head_.setAttribute('aria-expanded',on);if(on&&!done){done=true;mbody(m,body,to,cc)}};
  head_.onclick=()=>show_(body.hidden);show_(!!open);return c;
}
function mbody(m,box,to,cc){
  const p=parts(m),list=l=>l.map(x=>x.n?x.n+' <'+x.e+'>':x.e).join(', '),atts=p.files.filter(a=>!a.inl);
  box.append(el('p',{className:'mto'},'Para: '+(list(to)||'—'),...(cc.length?[el('br'),'Copia: '+list(cc)]:[]),el('br'),mday(m.internalDate,true)));
  if(p.html)box.append(...mhtml(m,p));else box.append(mtext(p.text||'(sin texto)'));
  if(!atts.length)return;
  const about=headOf(m,'subject')+' '+atts.map(a=>a.name).join(' ');
  box.append(el('div',{className:'matt'},el('strong',{textContent:count(atts.length,'adjunto','adjuntos')}),...atts.map(a=>{const f={id:m.id+a.name,name:a.name,mimeType:a.type,size:a.size};
    const b=el('button',{type:'button',title:a.name,onclick:()=>popup([{i:'open',t:'Ver',f:async()=>{const x=await mload(m,[a]);f.blob=x[0];f.mimeType=x[0].type;await view(f)}},{i:'folder',t:'Guardar en Drive…',f:async()=>mailKeep(await mload(m,[a]),about)},{i:'offline',t:'Descargar',f:async()=>saveBlob((await mload(m,[a]))[0],a.name)}],b)},ic(LOOK[look(f)]?.[0]||'text'),el('span',{},el('b',{textContent:a.name}),el('small',{textContent:size(a.size)})));return b}),
    atts.length>1?mbtn('folder','Guardar todos en Drive…',async()=>mailKeep(await mload(m,atts),about)):null));
}
async function mload(m,l){const r=await run('Descargando',l,a=>attFile(m,a),2);if(r.bad.length)throw r.bad[0][1];if(r.ok.length<l.length)throw Error('descarga cancelada');return l.map(a=>r.ok.find(x=>x[0]==a)[1])}
// Texto sencillo: con los colores de la app y los enlaces activos
function mtext(t){
  const d=el('div',{className:'mtxt'});let i=0;
  for(const x of t.matchAll(/https?:\/\/[^\s<>"]+[^\s<>".,;:)\]!?]/g)){d.append(t.slice(i,x.index),el('a',{href:x[0],target:'_blank',rel:'noopener noreferrer',textContent:x[0]}));i=x.index+x[0].length}
  d.append(t.slice(i));return d;
}
/* Correos con formato: van en un marco aislado, sin programas y sin cargar nada de internet, para que el remitente no sepa que se han abierto */
function mhtml(m,p){
  const d=new DOMParser().parseFromString(p.html,'text/html');
  d.querySelectorAll('script,iframe,frame,object,embed,base,meta,link,input,button,select,textarea,audio,video,title').forEach(x=>x.remove());
  d.querySelectorAll('form').forEach(x=>x.replaceWith(...x.childNodes));
  d.querySelectorAll('*').forEach(x=>{for(const a of[...x.attributes])if(/^on/i.test(a.name))x.removeAttribute(a.name)});
  d.querySelectorAll('a,area').forEach(a=>{const h=(a.getAttribute('href')||'').trim();if(/^(https?|mailto|tel):/i.test(h)){a.target='_blank';a.rel='noopener noreferrer';a.title=h}else a.removeAttribute('href')});
  const far=/(src|background)\s*=\s*["']?\s*(https?:)?\/\/|url\(\s*["']?\s*(https?:)?\/\//i.test(d.documentElement.innerHTML),pics=[...d.querySelectorAll('img')].filter(i=>/^cid:/i.test(i.getAttribute('src')||''));
  const cids=pics.map(i=>[i,i.getAttribute('src').slice(4)]);cids.forEach(([i],k)=>{i.removeAttribute('src');i.dataset.c=k});
  const dark=document.documentElement.dataset.theme!='light',f=el('iframe',{className:'mframe'+(dark?' dark':''),title:'Contenido del correo'});f.setAttribute('sandbox','allow-same-origin allow-popups allow-popups-to-escape-sandbox');f.referrerPolicy='no-referrer';
  const draw=()=>{f.srcdoc=`<!DOCTYPE html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline';img-src data:${mimg.has(m.id)?' https: http:':''}"><meta name="referrer" content="no-referrer"><style>html{background:#fff;color:#111;overflow-x:auto;overflow-y:hidden}body{margin:0;padding:10px;font:15px/1.5 "Segoe UI",system-ui,sans-serif;overflow-wrap:anywhere}img{max-width:100%;height:auto}pre{white-space:pre-wrap}@media(max-width:600px){table{width:auto!important;max-width:100%!important}td,th{width:auto!important;min-width:0!important}}</style>${[...d.querySelectorAll('style')].map(s=>s.outerHTML).join('')}<style>html,body{height:auto!important;min-height:0!important}.__d img{filter:invert(1) hue-rotate(180deg)}</style></head>${d.body.outerHTML}</html>`};
  f.onload=()=>{
    const w=f.contentDocument;if(!w?.body)return;
    // Con fondo oscuro, el texto gris claro sobre blanco casi no se vería: se refuerza
    const luma=c=>(.213*c[0]+.715*c[1]+.072*c[2])/255,rgba=s=>(s.match(/[\d.]+/g)||[0,0,0,0]).map(Number),weak=[];
    for(const x of w.body.querySelectorAll('*')){
      if(![...x.childNodes].some(n=>n.nodeType==3&&n.data.trim())&&x.tagName!='IMG')continue;
      let b=x,ok=true;for(;b;b=b.parentElement){const s=w.defaultView.getComputedStyle(b);if(s.backgroundImage!='none'){ok=false;break}const c=rgba(s.backgroundColor);if(c.length<4||c[3]>.5){ok=luma(c)>.6;break}}
      const c=rgba(w.defaultView.getComputedStyle(x).color),l=luma(c);if(ok&&l>.4)weak.push([x,x.style.getPropertyValue('color'),x.style.getPropertyPriority('color'),`rgb(${c.slice(0,3).map(v=>Math.round(v*.4/l))})`]);
    }
    const tone=()=>{const on=f.classList.contains('dark');w.documentElement.classList.toggle('__d',on);for(const[x,c,p,n]of weak)on?x.style.setProperty('color',n,'important'):x.style.setProperty('color',c,p)};tone();f.tone=tone;

    // Los correos anchos se encogen hasta caber en la pantalla
    const fit=()=>{if(!f.isConnected)return;w.body.style.zoom=1;const k=f.clientWidth/w.documentElement.scrollWidth;if(k<.99)w.body.style.zoom=Math.max(.45,k);f.style.height='0';f.style.height=w.documentElement.scrollHeight+2+'px'};
    fit();w.querySelectorAll('img').forEach(i=>{i.addEventListener('load',fit);i.addEventListener('error',fit)});f.fit=fit;let wd=f.clientWidth;new ResizeObserver(()=>{if(f.clientWidth!=wd){wd=f.clientWidth;fit()}}).observe(f);
    cids.forEach(async([,c],k)=>{const a=p.files.find(x=>x.cid==c),i=w.querySelector(`img[data-c="${k}"]`);if(a&&i&&/^image\/(?!svg)/.test(a.type))try{const b=await attBytes(m,a);i.src=await dataUrl(new Blob([b],{type:a.type}))}catch(e){}});
    w.addEventListener('click',e=>{
      const a=e.target.closest?.('a[href]');if(!a)return;const h=a.getAttribute('href');
      if(/^mailto:/i.test(h)){e.preventDefault();return compose({to:people(decodeURIComponent(h.slice(7).split('?')[0]))})}
      // Aviso si el texto del enlace dice una web y lleva a otra
      const say_=a.textContent.trim().match(/^(?:https?:\/\/)?((?:[\w-]+\.)+[a-z]{2,})(?:[\/?#]\S*)?$/i)?.[1];let host='';try{host=new URL(h).hostname}catch(x){}
      const base_=s=>s.toLowerCase().split('.').slice(-2).join('.');
      if(say_&&host&&base_(say_)!=base_(host)){e.preventDefault();ask('Este enlace lleva a otro sitio','Pone «'+say_+'», pero abre «'+host+'». Puede ser un engaño.',[['Abrir de todas formas',true]]).then(v=>{if(v)window.open(h,'_blank','noopener,noreferrer')})}
    });
  };draw();
  const bar=el('div',{className:'mopt'});
  if(far&&!mimg.has(m.id)){const b=mbtn('image','Mostrar imágenes',()=>{mimg.add(m.id);b.remove();draw()});b.title='Están en internet: al cargarlas, el remitente puede saber que has abierto el correo';bar.append(b)}
  if(dark){const b=mbtn('paint','Ver con fondo claro',()=>{const on=f.classList.toggle('dark');f.tone?.();b.lastChild.textContent=on?'Ver con fondo claro':'Ver con fondo oscuro'});bar.append(b)}
  return[bar,f];
}
const dataUrl=b=>new Promise((ok,ko)=>{const r=new FileReader;r.onload=()=>ok(r.result);r.onerror=()=>ko(r.error);r.readAsDataURL(b)});
/* Adjuntos a una carpeta de Drive: se propone la que mejor encaja con el asunto */
async function mailKeep(files,about){
  const dirs=await dirsNow();if(!dirs)return;const p=placer(dirs,chatPlace(dirs,about,[]),'Carpeta propuesta');
  const save=btn('Guardar aquí',async()=>{
    const at=p.to,to=at[at.length-1].id,names=new Set((await query(`'${to}' in parents and trashed=false`)).map(f=>fold(f.name)));
    const r=await run('Guardando en Drive',files,f=>{const x=f.name.replace(/[\\/]/g,'-').match(/^(.*?)(\.\w{1,8})?$/s),n=freeName(names,x[1],x[2]||'');return sendFile(new File([f],n,{type:f.type,lastModified:Date.now()}),to,null,()=>{})});tree=null;
    report(r,count(r.ok.length,'archivo guardado','archivos guardados')+' en '+at.map(x=>x.name).join(' › '),async()=>{for(const[,f]of r.ok)await patch(f.id,{},{trashed:true});tree=null;toast('Están en la papelera de Drive')});
  });save.className='pri';
  dialog('Guardar en Drive',[para(files.map(f=>f.name).join(', ')),...p.items,save],'Cancelar');
}

/* --- Escribir --- */
const others=m=>{const f=people(headOf(m,'reply-to')),from=people(headOf(m,'from')),l=mine_(from[0]?.e||'')?[]:f.length?f:from,seen_=new Set();return[...l,...people(headOf(m,'to')),...people(headOf(m,'cc'))].filter(p=>{const k=p.e.toLowerCase();if(mine_(k)||seen_.has(k))return false;seen_.add(k);return true})};
const quoteOf=m=>{const p=parts(m);return(p.text||plainOf(p.html)).replace(/\r/g,'').trim()};
const fresh=x=>({to:[],cc:[],bcc:[],subject:'',body:'',files:[],quote:'',keep:true,thread:'',refs:'',reply:'',draft:'',dirty:false,...x});
async function compose(x={}){
  online();if(!mailOn){mgoal=()=>compose(x);return needMail()}
  if(W?.dirty){const a=await ask('Tienes un correo a medias','«'+(W.subject||cut_(W.body,40)||'Sin asunto')+'»',[['Seguir con ese','old'],['Guardarlo en Borradores y empezar otro','save'],['Descartarlo y empezar otro','new']]);if(!a)return;if(a=='old')return write();if(a=='save')await draftSave(true)}
  W=fresh(x);if(x.files?.length||x.quote)W.dirty=true;return write();
}
function answer(m,all){
  const from=people(headOf(m,'from'))[0]||{e:''},l=others(m),own=mine_(from.e),first=own?people(headOf(m,'to')).filter(p=>!mine_(p.e)):l.slice(0,Math.max(1,people(headOf(m,'reply-to')).length)),s=headOf(m,'subject'),id=headOf(m,'message-id');
  const k=new Set(first.map(p=>p.e.toLowerCase()));
  return compose({to:first,cc:all?l.filter(p=>!k.has(p.e.toLowerCase())):[],subject:/^(re|rv):/i.test(s)?s:'Re: '+s,thread:m.threadId,reply:id,refs:(headOf(m,'references')+' '+id).trim(),quote:`El ${mday(m.internalDate,true)}, ${nameOf(from)} <${from.e}> escribió:\n`+quoteOf(m).replace(/^/gm,'> ')});
}
async function forward(m){
  const p=parts(m),s=headOf(m,'subject'),files=p.files.length?await mload(m,p.files):[];
  return compose({subject:/^(fwd?|rv):/i.test(s)?s:'Fwd: '+s,files,quote:['---------- Mensaje reenviado ----------','De: '+headOf(m,'from'),'Fecha: '+mday(m.internalDate,true),'Asunto: '+s,'Para: '+headOf(m,'to'),'',quoteOf(m)].join('\n')});
}
async function openDraft(id){
  const d=await gm(`drafts/${id}?format=full`),m=d.message,p=parts(m),files=p.files.length?await mload(m,p.files):[];
  await compose({to:people(headOf(m,'to')),cc:people(headOf(m,'cc')),bcc:people(headOf(m,'bcc')),subject:headOf(m,'subject'),body:(p.text||plainOf(p.html)).replace(/\r/g,''),files,draft:id,thread:m.threadId,reply:headOf(m,'in-reply-to'),refs:headOf(m,'references')});
}
/* Enviar por correo archivos de Drive; los documentos de Google van en PDF */
async function mailFiles(l){
  const r=await run('Preparando los adjuntos',l,async f=>{const x=await download(f);return new File([x.blob],x.name,{type:x.mimeType})},2);if(r.bad.length)throw r.bad[0][1];if(r.stopped)return;
  const files=r.ok.map(x=>x[1]);if(W?.dirty&&await ask('Tienes un correo a medias','¿Dónde pongo '+count(files.length,'el archivo','los archivos').replace(/^1 /,'')+'?',[['En ese correo',true],['En uno nuevo',false]])){fits([...W.files,...files]);W.files.push(...files);return write()}
  fits(files);return compose({files,subject:files.length==1?files[0].name.replace(/\.\w+$/,''):''});
}
/* Adjuntar a un correo: se abre en EDIFICIO y se puede marcar en varias carpetas; lo del propio aparato, con su botón */
async function attach(w,local){
  dict_?.stop();let all=null,fail='';
  try{
    if(!root)throw Error('pulsa Conectar');
    toast('Leyendo tus carpetas…');const m=$('msg'),was=[m.className,[...m.childNodes],m.hidden],at=seq,l=await everything();
    if(at!=seq)return $('toast').hidden=true;m.className=was[0];m.replaceChildren(...was[1]);m.hidden=was[2];all=[...l,...outside];
  }catch(e){fail=e.message}
  $('toast').hidden=true;
  const own=mbtn('pc',PC?'Elegir de este ordenador':'Elegir de este dispositivo',()=>{$('dlg').close();local()},'aown');
  if(!all)return dialog('Adjuntar archivos',[para('No se puede abrir Drive: '+fail+'.'),own],'Cancelar');
  const marked=new Map(),last=f=>f.trail[f.trail.length-1].id,byName=(a,b)=>ESN.compare(a.name,b.name),top_={id:root.id,name:root.name},apart=APART.map(apartDir).filter(Boolean),far=new Set([...apart,...links].map(d=>d.id));
  const can=f=>{try{source(target(f));return true}catch(e){return false}},isLinkDir=f=>f.shortcutDetails?.targetMimeType==FOLDER;
  let at=[top_];
  const box=el('div',{className:'pcl apick'}),where_=el('div',{className:'awhere'}),q=el('input',{type:'search',ariaLabel:'Buscar por nombre',oninput:()=>draw()}),sum=el('p',{className:'muted asum'});
  const go_=t=>{at=t;q.value='';box.scrollTop=0;draw();watch_('att',at.length>1&&(()=>{if($('dlg').open&&box.isConnected)go_(at.slice(0,-1))}))};
  const dirRow=(d,i='folder')=>el('button',{type:'button',className:'cmd',onclick:()=>go_([...at,{id:d.id,name:d.name}])},ic(i),el('span',{textContent:d.name}));
  const fileRow=(f,path)=>{const ok=can(f),c=el('input',{type:'checkbox',checked:marked.has(f.id),disabled:!ok,ariaLabel:'Marcar '+f.name,onchange:()=>{c.checked?marked.set(f.id,f):marked.delete(f.id);tell()}});
    return el('label',{className:'r'},c,picture(f),el('span',{},f.name,el('small',{textContent:[ok?gtype(f)?'irá en PDF':size(f.size):'solo se abre en Google Drive',when(f.modifiedTime),path].filter(Boolean).join(' · ')})))};
  const add=btn('',async()=>{
    const l=[...marked.values()];fits([...w.files,...l.map(f=>({size:+f.size||0}))]);
    const r=await run('Preparando los adjuntos',l,async f=>{const x=await download(f);return new File([x.blob],x.name,{type:x.mimeType})},2);if(r.stopped||W!=w)return;
    const files=r.ok.map(x=>x[1]);fits([...w.files,...files]);if(files.length){w.files.push(...files);w.dirty=true;w.paint?.()}
    if(r.bad.length)throw Error('no se ha podido adjuntar «'+r.bad[0][0].name+'»: '+r.bad[0][1].message);
  });add.className='pri';
  const tell=()=>{const l=[...marked.values()],n=l.length,b=[...w.files,...l].reduce((s,f)=>s+(+f.size||0),0),big=b>MAXM*.73;add.textContent=n?'Adjuntar '+count(n,'archivo','archivos'):'Marca lo que quieras adjuntar';add.disabled=!n||big;
    sum.textContent=big?'Ocupan '+size(b)+' y Gmail no admite más de unos 17 MB por correo. Desmarca alguno.':n?l.slice(0,3).map(f=>f.name).join(', ')+(n>3?' y '+(n-3)+' más':''):''};
  function draw(){
    const cur=at[at.length-1],home_=at.length==1,t=fold(q.value).split(/\s+/).filter(Boolean);q.placeholder='Buscar en '+cur.name;
    where_.replaceChildren(...at.flatMap((d,i)=>[i?el('i',{textContent:'›'}):null,i<at.length-1?el('button',{type:'button',textContent:d.name,onclick:()=>go_(at.slice(0,i+1))}):el('strong',{textContent:d.name})]).filter(Boolean));
    if(t.length){
      const l=all.filter(f=>!isDir(f)&&!isLinkDir(f)&&(home_?f.trail[0].id==root.id&&!f.trail.some(d=>far.has(d.id)):f.trail.some(d=>d.id==cur.id))&&t.every(x=>fold(f.name).includes(x))).sort(SORT.date);
      box.replaceChildren(...l.slice(0,150).map(f=>fileRow(f,f.trail.slice(1).map(d=>d.name).join(' › '))));
      if(l.length>150)box.append(para('Hay '+count(l.length-150,'más','más')+'. Escribe algo más para acortar la lista.'));
      if(!l.length)box.append(para('Ningún archivo de '+cur.name+' se llama así.'+(home_&&far.size?' Para buscar en otra carpeta, entra antes en ella.':'')));return;
    }
    const here_=all.filter(f=>last(f)==cur.id&&!isLinkDir(f)),dirs=here_.filter(d=>isDir(d)&&!(home_&&far.has(d.id))).sort(byName),files=here_.filter(f=>!isDir(f)).sort(byName),more=home_?[...apart,...links]:[];
    box.replaceChildren(...(home_?[]:[el('button',{type:'button',className:'cmd',onclick:()=>go_(at.slice(0,-1))},ic('up'),el('span',{textContent:'Volver a '+at[at.length-2].name}))]),...dirs.map(d=>dirRow(d)),...files.map(f=>fileRow(f)),...(more.length?[el('small',{className:'asep',textContent:'Otras carpetas'}),...more.map(d=>dirRow(d))]:[]));
    if(!here_.length&&!more.length)box.append(para('Esta carpeta está vacía.'));
  }
  draw();tell();dialog('Adjuntar archivos',[where_,q,box,sum,add,own],'Cancelar');
  const d=$('dlg'),end=()=>{if(d.open)return;d.removeEventListener('close',end);watch_('att')};d.addEventListener('close',end);
}
const MAXM=25e6,fits=l=>{const n=l.reduce((s,f)=>s+f.size,0);if(n>MAXM*.73)throw Error('los adjuntos ocupan '+size(n)+' y Gmail no admite más de unos 17 MB por correo')};
/* Direcciones dictadas: se separan al decir «siguiente» o cuando una acaba en «punto com» y empieza otra. «Borra el último» quita la última y «empieza de nuevo» las quita todas.
   Lo oído se vuelve a leer entero cada vez, partiendo de la lista que había al empezar: así da igual que el reconocedor se corrija sobre la marcha */
const SAYHELP='Di «siguiente» entre una dirección y otra, «borra el último» o «empieza de nuevo». Si algo se puede escribir de dos formas (i o y, 15 o quince), podrás elegir.';
const SAYCMD=[[/(?<!\p{L})(?:(?:empieza|empezar|empezamos|comienza|comenzar|vuelve a empezar|volver a empezar)(?: (?:de nuevo|otra vez|desde el principio|de cero))?|(?:b[oó]rra|quita|elim[ií]na)(?:r)?(?:los|las|lo)? tod[oa]s?|(?:b[oó]rra|qu[ií]ta|elim[ií]na)(?:los|las))(?!\p{L})[.,;]?/giu,'\x03'],
  [/(?<!\p{L})(?:borrar?|quitar?|eliminar?) (?:el |la |lo )?(?:[uú]ltim[oa]|anterior|es[eao])(?: (?:correo|direcci[oó]n|remitente))?(?!\p{L})[.,;]?/giu,'\x02'],
  [/(?<!\p{L})(?:(?:el |la )?siguiente(?: (?:correo|direcci[oó]n|remitente))?|otro correo|otra direcci[oó]n|otro remitente|coma)(?!\p{L})[.,;]?|[,;]/giu,'\x01'],
  [/((?:arroba|@)[^\x01-\x03]*?(?:\s+punto\s+|\.)(?:com|es|org|net|gal|eu|info))\s+(?!punto(?!\p{L})|\.)(?=[^\s\x01-\x03])/giu,'$1\x01']];
const sayMarks=t=>{for(const[a,b]of SAYCMD)t=t.replace(a,b);return t};
function sayAddr(t){
  t=t.trim().replace(/^y\s+/i,'').replace(/[.\s]+$/,'');if(!/@|(?<!\p{L})arroba(?!\p{L})/iu.test(t))return t;
  return t.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s*\barroba\b\s*/g,'@').replace(/\s*\bguion bajo\b\s*/g,'_').replace(/\s*\bguion\b\s*/g,'-').replace(/\s*\bpunto\b\s*/g,'.').replace(/@(gmail|hotmail|outlook|yahoo|icloud)\s+(com|es)$/,'@$1.$2').replace(/\s+/g,'');
}
/* Lo que al oído puede ser dos cosas: i latina o griega, b o v sueltas, 15 o quince. «sayParts» devuelve la dirección en trozos: texto fijo o {o:[opciones],i:la elegida}.
   Si una sola de las combinaciones es de alguien conocido, sale ya marcada. Diciendo «i griega» o «15 en letras» no hay duda */
const NUMS={cero:0,uno:1,dos:2,tres:3,cuatro:4,cinco:5,seis:6,siete:7,ocho:8,nueve:9,diez:10,once:11,doce:12,trece:13,catorce:14,quince:15,dieciseis:16,diecisiete:17,dieciocho:18,diecinueve:19,veinte:20,veintiuno:21,veintidos:22,veintitres:23,veinticuatro:24,veinticinco:25,veintiseis:26,veintisiete:27,veintiocho:28,veintinueve:29,treinta:30,cuarenta:40,cincuenta:50,sesenta:60,setenta:70,ochenta:80,noventa:90,cien:100,ciento:100,doscientos:200,trescientos:300,cuatrocientos:400,quinientos:500,seiscientos:600,setecientos:700,ochocientos:800,novecientos:900,mil:1000};
const NUMW=Object.fromEntries(Object.entries(NUMS).map(([w,n])=>[n,w]).reverse()),NUM1='(?:\\d{1,3}(?:\\.\\d{3})+(?!\\d)|\\d+|(?:treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa) y (?:uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve)(?![a-z])|(?:'+Object.keys(NUMS).join('|')+')(?![a-z]))';
const NUMR=new RegExp('^('+NUM1+'(?:\\s+'+NUM1+')*)(?:\\s+(?:en|con) (letras?|numeros?|cifras?)(?![a-z]))?'),KNOWNDOM=/^(?:gmail|googlemail|hotmail|outlook|yahoo|icloud|live|msn|telefonica|movistar|mundo-r)\./;
const inWords=n=>NUMW[n]||(n<100?NUMW[n-n%10]+'y'+NUMW[n%10]:'');
function sayNum(m,force,alone){
  const l=m.match(new RegExp(NUM1,'g')),words=l.some(x=>!/\d/.test(x)),dots=l.some(x=>x.includes('.'));let out='',cur=null,w='';
  for(const x of l){
    const d=/\d/.test(x),v=d?0:x.split(' y ').reduce((s,y)=>s+NUMS[y],0);
    if(d){const y=x.replace(/\./g,'');if(cur!=null)out+=cur;cur=null;out+=y;w=w==null||y.length>1&&y[0]=='0'||+y>100?null:w+inWords(+y)}
    else{
      if(cur==null)cur=v;else if(v==1000&&cur>1&&cur<1000)cur*=1000;else if(cur%1000==0&&cur&&v&&v<1000||cur%100==0&&cur%1000&&v&&v<100)cur+=v;else{out+=cur;cur=v}
      if(w!=null)w+=x.replace(/ /g,'');
    }
  }
  if(cur!=null)out+=cur;if(force)return[force[0]=='l'&&w?w:out];
  const o=[out];if(w)o.push(w);if(dots)o.push(l.join(''));return o.length>1?[{o,i:words&&alone&&w?1:0}]:[out];
}
function sayBits(s,dom){
  const r=[];let first=true;
  while(s){
    let m=s.match(/^\s+/);if(m){s=s.slice(m[0].length);continue}
    if(m=s.match(NUMR)){const rest=s.slice(m[0].length);r.push(...sayNum(m[1],m[2],dom||first&&!rest.trim()));s=rest}
    else if(m=s.match(/^[a-z]+/i)){
      const w=m[0],prev=r.length&&/[a-z]{3}$/.test(r[r.length-1]),next=/^\s+[a-z]{3}/.test(s.slice(w.length));s=s.slice(w.length);
      if(/^[A-Z]$/.test(w))r.push(w.toLowerCase());
      else if(w=='y'&&first&&!dom&&next);
      else if(w=='i'||w=='y')r.push({o:['i','y'],i:w=='y'&&prev&&next?1:0});
      else if(w=='b'||w=='v')r.push({o:['b','v'],i:w=='v'?1:0});
      else if(dom)r.push(w);
      else{const a=/^[iy][aeou]/.test(w)||w.length<4&&/^[iy]/.test(w)?1:0,z=/[iy]$/.test(w)?1:0,iy=c=>({o:['i','y'],i:c=='y'?1:0});if(a)r.push(iy(w[0]));if(w.length>a+z)r.push(w.slice(a,w.length-z));if(z)r.push(iy(w[w.length-1]))}
    }else{r.push(s[0]);s=s.slice(1)}
    first=false;
  }
  return r;
}
const sayJoin=q=>q.map(x=>x.o?x.o[x.i]:x).join('');
const sayNorm=t=>t.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s*\barroba\b\s*/g,'@').replace(/\b[iy] griega\b/g,' Y ').replace(/\b[iy] latina\b/g,' I ').replace(/\b(?:uve doble|doble uve|doble u)\b/g,' W ').replace(/\buve\b/g,' V ')
  .replace(/\s*\bguion bajo\b\s*/g,'_').replace(/\s*\bguion\b\s*/g,'-').replace(/\s*\bpunto\b\s*/g,'.').replace(/@\s*(gmail|hotmail|outlook|yahoo|icloud)\s+(com|es)$/,'@$1.$2');
/* Una dirección a medias, antes de oír «arroba»: se distingue de un nombre por los números y las letras sueltas */
const looksAddr=t=>{const s=sayNorm(t).trim();return/\d|[A-Z]|^[a-z]{1,2}(?=\s|$)|\s[^aeoy\s\d](?=\s|$)/.test(s)||/\s/.test(s)&&s.split(/\s+/).length<4&&new RegExp('\\s'+NUM1+'$').test(s)};
const sayTail=t=>/@|(?<!\p{L})arroba(?!\p{L})/iu.test(t)||!looksAddr(t)?sayParts(t):sayBits(sayNorm(t.trim().replace(/[.\s]+$/,'')));
function sayParts(t){
  t=t.trim().replace(/[.\s]+$/,'');if(!/@|(?<!\p{L})arroba(?!\p{L})/iu.test(t))return[t.replace(/^y\s+/i,'')];
  t=sayNorm(t);
  const k=t.indexOf('@'),d=t.slice(k+1).trim(),j=d.lastIndexOf('.');
  let q=[...sayBits(t.slice(0,k)),'@',...(KNOWNDOM.test(d)||j<0?[d.replace(/\s+/g,'').toLowerCase()]:[...sayBits(d.slice(0,j),true),d.slice(j).replace(/\s+/g,'').toLowerCase()])];
  q=q.reduce((a,x)=>{if(!x.o&&a.length&&!a[a.length-1].o)a[a.length-1]+=x;else a.push(x);return a},[]);const ds=q.filter(x=>x.o);
  if(ds.length&&ds.length<7){
    const a=agenda().l,was=ds.map(x=>x.i),known=()=>{const e=sayJoin(q);return e in a||vip.some(v=>v.e==e)};
    if(!known()){
      let all=[[]];for(const x of ds)all=all.flatMap(c=>x.o.map((_,i)=>[...c,i]));
      const hit=all.filter(c=>{ds.forEach((x,i)=>x.i=c[i]);return known()});ds.forEach((x,i)=>x.i=(hit.length==1?hit[0]:was)[i]);
    }
  }
  return q;
}
// La dirección con sus dudas, para elegir con el dedo o el ratón. «done(e)» recibe cómo queda
const sayOpts=(o,at,f)=>el('span',{className:'mdos'},...o.map((s,i)=>el('button',{type:'button',textContent:{i:'i latina',y:'y griega',I:'I latina',Y:'Y griega'}[s]||s,ariaPressed:String(at==i),onclick:()=>f(i)})));
function sayPick(p,done,ok){
  let j=0;
  return el('div',{className:'mdub',role:'group',ariaLabel:'Comprueba '+p.e},el('small',{textContent:ok?'¿Está bien escrita? Elige lo correcto:':'Elige lo correcto y sigue dictando:'}),
    el('div',{},...p.q.map(x=>{if(!x.o)return el('span',{textContent:x});const k=j++;return sayOpts(x.o,x.i,i=>{x.i=i;done(sayJoin(p.q),k,x)})}),ok?el('button',{type:'button',className:'mok',textContent:'Está bien',onclick:ok}):null));
}
// Dudas de la dirección que se está diciendo. Solo se vuelve a pintar si cambia, para no quitar el botón de debajo del dedo
function sayLive(host,voz){let sig='';return q=>{const l=q?.some(x=>x.o)?q:null,g=JSON.stringify(l);if(g==sig)return;sig=g;host.replaceChildren(...(l?[sayPick({e:sayJoin(l),q:l},(e,k,x)=>voz().chose(null,k,x))]:[]))}}
function sayMails(o){
  let base=null,skip=false,carry='',gen=0,last=null;const sel=new Map(),key=(n,j,x)=>n+':'+j+':'+x.o.join('|');
  // Trozos de una dirección con lo que ya se haya elegido para ella
  const parts=(t,n)=>{const q=sayTail(t);q.filter(x=>x.o).forEach((x,j)=>{const s=sel.get(key(n,j,x));if(s!=null)x.i=s});return q};
  const same=(a,b)=>sayJoin(sayTail(b)).toLowerCase().startsWith(sayJoin(sayTail(a)).toLowerCase());
  return{on:()=>!!base,
    // Algo cambiado a mano mientras se dicta: lo ya oído no se vuelve a aplicar encima
    hand(){carry='';last=null;sel.clear();if(base){skip=true;try{dict_?.r?.stop()}catch(e){}}},
    // Elegida una opción de una dirección ya puesta (p) o de la que se está diciendo (sin p)
    chose(p,j,x){
      if(!p){if(last){sel.set(key(last.n,j,x),x.i);const y=last.q.filter(y=>y.o)[j];if(y)y.i=x.i;o.set(last.items,sayJoin(last.q),'',false,last.q)}}
      else if(base&&p.g==gen)sel.set(key(p.k,j,x),x.i);else this.hand();
    },
    okay(p){if(base&&p.g==gen)sel.set('ok'+p.k,1)},
    put(t,end){
      if(!skip){
        const at=/@|arroba/i,start=!base;if(start){base=[...o.get()];gen++}
        let items=[...base],tail='',bad='',full_=t,n=0;
        const joined=carry&&(at.test(carry)?!at.test(t)||/^\s*(?:arroba|@)/i.test(t):/^\s*(?:arroba(?!\p{L})|@|punto(?!\p{L})|\.|gui[oó]n(?!\p{L}))/iu.test(t)||looksAddr(carry)&&!same(carry,t)||/^\s*[\x01-\x03]/.test(sayMarks(t)));
        if(joined)full_=carry+' '+t;else if(start)sel.clear();
        const flush=()=>{const q=parts(tail,n),x=sayJoin(q);tail='';if(!x)return;let p=o.pick(x);if(p&&!sel.has('ok'+n)&&x.includes('@')&&q.some(y=>y.o))p={...p,q,k:n,g:gen};n++;if(!p)bad=x;else{bad='';if(!items.some(y=>y.e.toLowerCase()==p.e.toLowerCase()))items.push(p)}};
        for(const c of sayMarks(full_).split(/([\x01-\x03])/)){
          if(c=='\x01')flush();else if(c=='\x02'){if(tail.trim())tail='';else if(bad)bad='';else items.pop()}else if(c=='\x03'){items=[];tail=bad=''}else tail+=c;
        }
        const x=sayJoin(parts(tail,n));if(end&&x.includes('@')&&o.pick(x))flush();
        const q=parts(tail,n);
        if(end){carry=tail.trim();const keep=q.filter(x=>x.o).map((x,j)=>[key(0,j,x),x.i]);sel.clear();if(carry)for(const[k,i]of keep)sel.set(k,i)}
        last=tail.trim()?{items,q,n:end?0:n}:null;o.set(items,sayJoin(q),bad,end,q);
      }
      if(end){base=null;skip=false}
    }};
}
// Pinchar en cualquier parte de la fila (también en su nombre) lleva a la casilla para escribir
const rowGo=(row,inp)=>{row.addEventListener('click',e=>{if(!e.target.closest('button,input,.mpad,.mdubs,.msug,.mchip')&&!String(getSelection()))inp.focus()});return row};
function recips(label,l,hint){
  const box=el('div',{className:'mrec'}),inp=el('input',{type:'text',inputMode:'email',autocomplete:'off',spellcheck:false,ariaLabel:label,placeholder:hint||''}),chips=el('span',{className:'mchips'}),sug=el('div',{className:'msug',hidden:true}),dub=el('div',{className:'mdubs'}),now_=el('div',{className:'mdubs'}),liv=sayLive(now_,()=>voz);inp.setAttribute('autocapitalize','none');
  // Con la dirección ya puesta, sus dudas se cierran solas; «Cambiar» las vuelve a abrir
  const draw=()=>{dub.replaceChildren(...l.filter(p=>p.q&&p.open).map(p=>sayPick(p,(e,k,x)=>{voz.chose(p,k,x);p.e=e;p.n=agenda().l[e]?.n||'';touch();if(p.q.filter(y=>y.o).length<2){voz.okay(p);delete p.q}draw()},()=>{voz.okay(p);delete p.q;draw()})));chips.replaceChildren(...l.map((p,i)=>el('span',{className:'mchip'+(MAILRE.test(p.e)?'':' bad'),title:p.e},el('span',{textContent:p.n||p.e}),p.q&&!p.open?el('button',{type:'button',className:'mchg',textContent:'Cambiar',title:'Cambiar cómo está escrita '+p.e,onclick:()=>{p.open=true;draw()}}):'',ib('close','Quitar '+(p.n||p.e),()=>{voz.hand();l.splice(i,1);touch();draw()}))))};
  const touch=()=>{if(W)W.dirty=true};
  const add=p=>{if(!l.some(x=>x.e.toLowerCase()==p.e.toLowerCase())){l.push({n:p.n,e:p.e});touch()}inp.value='';liv();draw();hints()};
  const clean_=sayAddr;let told='',left=false;
  const commit=()=>{const t=clean_(inp.value).replace(/[,;]+$/,'');if(!t)return true;const f=people(t.replace(/;/g,','));if(f.length&&f.every(p=>MAILRE.test(p.e))){f.forEach(add);return true}return false};
  const hints=()=>{
    const s=document.activeElement==inp||inp.dataset.say?suggest(clean_(inp.value),new Set(l.map(p=>p.e.toLowerCase()))):[];sug.hidden=!s.length;
    sug.replaceChildren(...s.map(p=>el('div',{},el('button',{type:'button',className:'mpick',onpointerdown:e=>e.preventDefault(),onclick:()=>{voz.hand();add(p);inp.focus()}},el('b',{textContent:p.n||p.e}),p.n?el('small',{textContent:p.e}):null),
      el('button',{type:'button',className:'ib',title:'Olvidar a '+(p.n||p.e),ariaLabel:'Olvidar a '+(p.n||p.e),onpointerdown:e=>e.preventDefault(),onclick:()=>{const a=agenda(),k=p.e.toLowerCase();delete a.l[k];a.no.push(k);agendaSave();hints()}},ic('close')))));
  };
  inp.oninput=()=>{voz.hand();liv();if(/[,;]$/.test(inp.value))commit();hints()};inp.onfocus=hints;inp.onblur=()=>{setTimeout(()=>{if(document.activeElement!=inp&&!voz.on()){commit();delete inp.dataset.say;sug.hidden=true}},150)};
  inp.onkeydown=e=>{if(e.isComposing)return;if(e.key=='Enter'){e.preventDefault();if(!commit()){const b=sug.querySelector('.mpick');b&&inp.value.trim()?b.click():toast('Esa dirección no está completa')}}else if(e.key=='Backspace'&&!inp.value&&l.length){l.pop();touch();draw()}};
  const voz=sayMails({get:()=>l,
    pick(x){if(x.includes('@'))return MAILRE.test(x)?{n:agenda().l[x]?.n||'',e:x}:null;const s=suggest(x,new Set()),s1=s.filter(p=>fold(p.n||'')==fold(x));return s.length==1?s[0]:s1.length==1?s1[0]:null},
    set(items,tail,bad,end,q){
      liv(left?null:q);if(items.length!=l.length||items.some((p,i)=>p.e!=l[i].e||!p.q!=!l[i].q)){l.splice(0,l.length,...items.map(p=>({n:p.n,e:p.e,...(p.q&&{q:p.q,k:p.k,g:p.g})})));touch();draw()}
      inp.value=tail;if(tail)inp.dataset.say=1;else delete inp.dataset.say;hints();
      const t=bad?'No he podido añadir «'+bad+'». Repítelo o escribe su dirección.':end&&tail&&!tail.includes('@')&&!/^[a-z]{0,3}$|\d/.test(tail)&&!suggest(tail,new Set()).length?'No tengo guardado a «'+tail+'». Di o escribe su dirección.':'';if(t&&t!=told)toast(t);told=t;
    }});
  const mic=micBtn('Decir el nombre o la dirección',voz.put);
  box.append(el('label',{},el('span',{textContent:label})),el('div',{className:'mline'},chips,inp),mic||'',mic?el('small',{className:'msay',textContent:SAYHELP+' Si la dirección ya está puesta, pulsa «Cambiar».'}):'',sug,now_,dub);rowGo(box,inp);draw();
  const away=e=>{left=!e.composedPath().includes(box);if(!left)return;if(mic&&dict_?.b==mic)dict_.stop();liv();if(l.some(p=>p.open)){l.forEach(p=>{delete p.open});draw()}};
  return{away,box,commit,inp,hints};
}
/* Dictado: mientras está encendido va escribiendo lo que oye; se apaga al volver a pulsar */
let dict_=null;
function micBtn(text,put){
  if(!(window.SpeechRecognition||window.webkitSpeechRecognition))return null;
  const b=el('button',{type:'button',className:'ib mmic',title:text,ariaLabel:text,ariaPressed:'false',onclick:guard(()=>dictate(b,put))},ic('mic'));return b;
}
const SPOKEN=[[/\s*,?\s*punto y aparte[.,]?\s*/gi,'.\n'],[/\s*,?\s*(?:nueva línea|salto de línea)[.,]?\s*/gi,'\n'],[/\s*,?\s*punto y seguido[.,]?\s*/gi,'. '],[/\s*,?\s*punto y coma[.,]?\s*/gi,'; '],[/\s+dos puntos[.,]?(?=\s|$)/gi,':'],[/\s+coma[.,]?(?=\s|$)/gi,','],[/\s+punto final[.,]?$/gi,'.']];
const written=t=>{for(const[a,b]of SPOKEN)t=t.replace(a,b);return t.replace(/([.\n]\s*)(\p{Ll})/gu,(m,a,b)=>a+b.toUpperCase())};
async function dictate(b,put){
  const was=dict_;was?.stop();if(was?.b==b)return;hush();
  const R=window.SpeechRecognition||window.webkitSpeechRecognition,d=dict_={b,off:false,stop(){if(d.off)return;d.off=true;try{d.r?.stop()}catch(e){}setTimeout(()=>d.s?.getTracks().forEach(t=>t.stop()),400);b.classList.remove('on');b.setAttribute('aria-pressed','false');if(dict_==d)dict_=null}};
  b.classList.add('on');b.setAttribute('aria-pressed','true');
  if(!DROID){
    try{d.s=await navigator.mediaDevices.getUserMedia({audio:cfg.mic?{deviceId:{exact:cfg.mic}}:true}).catch(e=>{if(!cfg.mic||e.name=='NotAllowedError')throw e;return navigator.mediaDevices.getUserMedia({audio:true})})}
    catch(e){d.stop();throw Error(e.name=='NotAllowedError'?'falta el permiso del micrófono. Dáselo en el icono que hay junto a la dirección':'no se puede abrir el micrófono')}
    if(d.off)return d.s.getTracks().forEach(t=>t.stop());
  }
  let quiet=0;
  const go_=()=>{
    const x=d.r=new R;let last='',err='',bits=[];x.lang='es-ES';x.interimResults=true;x.continuous=!DROID;
    x.onresult=e=>{bits=[...e.results].map(y=>({t:y[0].transcript.trim(),f:!!y.isFinal})).filter(y=>y.t);last=bits.map(y=>y.t).join(' ');quiet=0;put(last,false,bits)};x.onerror=e=>{err=e.error};
    x.onend=()=>{
      if(last)put(last,true,bits);else quiet++;if(d.off)return;
      if((!err||err=='no-speech'||err=='aborted')&&quiet<4)return setTimeout(()=>{if(!d.off)go_()},250);
      d.stop();if(err&&err!='no-speech'&&err!='aborted')toast({'not-allowed':'Falta el permiso del micrófono.',network:'No hay conexión con el servicio de voz.','audio-capture':'No se puede abrir el micrófono.'}[err]||'No se ha podido escuchar ('+err+').');
    };
    try{d.s?x.start(d.s.getAudioTracks()[0]):x.start()}catch(e){try{x.start()}catch(e2){d.stop();toast('No se ha podido escuchar.')}}
  };go_();
}
/* Lo dictado en el asunto y en el texto: números (15 o quince) y letras sueltas (i o y, b o v) que se pueden escribir de dos formas */
const ACC={dieciseis:'dieciséis',veintidos:'veintidós',veintitres:'veintitrés',veintiseis:'veintiséis'},un_=w=>w.replace(/veintiuno$/,'veintiún').replace(/uno$/,'un'),inProse=n=>{
  if(n>999999)return'';if(n>999){const k=Math.floor(n/1000),r=n%1000;return(k>1?un_(inProse(k))+' ':'')+'mil'+(r?' '+inProse(r):'')}
  if(n>100&&n%100)return(n<200?'ciento':NUMW[n-n%100])+' '+inProse(n%100);const w=n in NUMW?NUMW[n]:NUMW[n-n%10]+' y '+NUMW[n%10];return ACC[w]||w};
// «uno» e «y» casi siempre son palabras normales; detrás de estas, no
const PLACE=/(?<!\p{L})(?:portal|bloque|letra|piso|puerta|escalera|local|planta|plaza|garaje|trastero|zona|grupo|apartado|punto|art[ií]culo|n[uú]mero|opci[oó]n|tipo|factura|presupuesto)\s+$/iu;
const plain=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const PNUM='(?:(?:treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa) y (?:uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve)|'+Object.keys(NUMS).flatMap(w=>ACC[w]?[ACC[w],w]:[w]).join('|')+')(?!\\p{L})';
const PNUMS=new RegExp('(?<!\\p{L})'+PNUM+'(?: '+PNUM+')*','giu'),PDIG=/(?<![\d\p{L}]|\d[.,:\/-]|\d{3} )(?:\d{1,3}(?:\.\d{3})+|\d{1,6})(?![\d\p{L}%ºª]|[.,:\/-]\d| \d{3})/gu,PLET=/(?<![\p{L}\d])(?:[ibv](?![\p{L}\d'’])|[iy](?=\p{L}{0,3}\d)|y(?=\s*[.,;:!?)]))/giu;
const sayPlain=t=>t.replace(/(?<!\p{L})[iy] griega(?!\p{L})/giu,'y').replace(/(?<!\p{L})[iy] latina(?!\p{L})/giu,'i')
  .replace(new RegExp('(?<![\\p{L}\\d])('+PNUM+'(?: '+PNUM+')*|\\d+) (?:en|con) (letras?|n[uú]meros?|cifras?)(?!\\p{L})','giu'),(m,a,b)=>{const d=/\d/.test(a);return/^l/i.test(b)?d?inProse(+a)||a:a:d?a:sayNum(plain(a),'n')[0]});
function sayDoubts(x,end,cap=true){
  const r=[],up=(w,s)=>(x.slice(0,s).trim()?/[.!?\n]\s*$/.test(x.slice(0,s)):cap)?w.replace(/^\p{Ll}/u,c=>c.toUpperCase()):w,add=(m,o,i)=>r.push({s:m.index,len:m[0].length,o,i});
  for(const m of x.matchAll(PDIG)){if(/^(?:19|20)\d\d$/.test(m[0])&&/(?:de|del|año) $/i.test(x.slice(0,m.index)))continue;const w=m[0][0]!='0'||m[0]=='0'?inProse(+m[0].replace(/\./g,'')):'';if(w)add(m,[m[0],up(w,m.index)],0)}
  for(const m of x.matchAll(PNUMS)){const w=plain(m[0]);const aft=x.slice(m.index+m[0].length);if(w=='uno'&&/^\s+\p{L}/u.test(aft)&&!PLACE.test(x.slice(0,m.index)))continue;const d=sayNum(w,'n')[0];add(m,[d,m[0]],1)}
  const let_=m=>{const c=m[0][0],C=c!=c.toLowerCase(),v=/[bv]/i.test(c)?['b','v']:['i','y'],l=C?v.map(y=>y.toUpperCase()):v;r.push({s:m.index,len:1,o:l,i:l.indexOf(c)})};
  for(const m of x.matchAll(PLET))let_(m);for(const m of x.matchAll(/(?<![\p{L}\d])y(?=\s+\p{L})/giu))if(PLACE.test(x.slice(0,m.index)))let_(m);
  const z=end&&x.match(/(?<![\p{L}\d])y\s*$/iu);if(z)let_(z);
  return r.sort((a,b)=>a.s-b.s);
}
/* Órdenes al dictar el asunto o el texto. Para no confundirlas con lo que se quiere escribir, «empieza de nuevo» tiene que decirse sola, tras una pausa; «borra el último» vale también al final de la frase */
const DICHELP='Haz una pausa y di «borra el último» (quita la última palabra), «borra la última letra», «borra la última frase» o «empieza de nuevo». Si algo se puede escribir de dos formas (15 o quince, i o y), podrás elegir.';
const OOPS='(?:(?:no|vale|bueno|perd[oó]n|espera|ay|a ver)[,.]? )*',DEL0=new RegExp('^'+OOPS+'(?:(?:empieza|empezar|empezamos|comienza|comenzar|vuelve a empezar|volver a empezar) (?:de nuevo|otra vez|desde el principio|de cero)|vuelve a empezar|volver a empezar|b[oó]rra(?:r|lo)? todo|b[oó]rralo)[.,;!]*$','iu'),
  // 1: una letra; 2: lo último dicho de un tirón; si no, la última palabra
  DEL1=/(?<!\p{L})(?:b[oó]rra(?:r|me|lo)?|quitar?|eliminar?) (?:(?:el|la|lo) )?(?:([uú]ltima letra|[uú]ltimo car[aá]cter)|([uú]ltima frase|[uú]ltimo que he dicho|anterior|eso)|[uú]ltim[oa](?: palabra)?)[.,;!]*$/iu;
const noWord=s=>s.replace(/\s*\S+\s*$/,''),noChar=s=>[...s.trimEnd()].slice(0,-1).join('');
// Mete lo dictado donde estaba el cursor, con sus espacios y mayúsculas. En «host» salen las dudas, para elegir
// «said»: las frases dichas de un tirón ({s,len}), para poder borrar la última; se mueven con el texto
function dictTo(area,host){
  let a=null,z='',ahead='',lt='',lp=null,val=area.value,own=false,live=[],done=[],cur=[],sig='',said=[],wiped=false,dead=false;const sel=new Map(),hid=new Set();
  const write_=(v,c)=>{area.value=v;if(c!=null)area.setSelectionRange(c,c);moved();own=true;area.dispatchEvent(new Event('input'));own=false};
  // Al cambiar el texto, las dudas de antes se mueven con él; si se ha tocado la propia palabra, desaparecen
  const moved=typed=>{const b=val,n=area.value;if(b==n)return;let p=0,s=0;const m=Math.min(b.length,n.length);while(p<m&&b[p]==n[p])p++;while(s<m-p&&b[b.length-1-s]==n[n.length-1-s])s++;
    done=done.filter(d=>d.s+d.len<=p||d.s>=b.length-s).map(d=>d.s+d.len<=p?d:{...d,s:d.s+n.length-b.length}).filter(d=>n.substr(d.s,d.len)==d.o[d.i]);
    if(typed)said=said.map(d=>d.s+d.len<=p?d:d.s>=b.length-s?{...d,s:d.s+n.length-b.length}:d.s<=p&&d.s+d.len>=b.length-s?{...d,len:d.len+n.length-b.length}:null).filter(d=>d&&d.len>0);val=n};
  const choose=(d,i)=>{
    if(live.includes(d)){sel.set(d.k,i);return put(lt,false,lp)}
    const v=area.value,w=d.o[i],e=d.s+d.len,df=w.length-d.len;
    if(a!=null){if(e<=a.length)a=a.slice(0,d.s)+w+a.slice(e);else{const q=d.s-ahead.length;if(q>=0)z=z.slice(0,q)+w+z.slice(q+d.len)}}
    said=said.map(x=>x.s>d.s?{...x,s:x.s+df}:x.s+x.len>=e?{...x,len:x.len+df}:x);
    done=done.map(x=>x==d?{...d,i,len:w.length}:x.s>d.s?{...x,s:x.s+df}:x);val=v.slice(0,d.s)+w+v.slice(e);write_(val,val.length-(v.length-Math.max(area.selectionEnd,e)));draw();
  };
  const draw=()=>{
    if(!host)return;const l=cur=[...done,...live].sort((x,y)=>y.s-x.s),v=area.value,ctx=d=>[(v.slice(0,d.s).match(/(?:\S+\s+){0,2}\S*$/)||[''])[0].replace(/\s+/g,' '),(v.slice(d.s+d.len).match(/^\S*(?:\s+\S+)?/)||[''])[0].replace(/\s+/g,' ')];
    const g=JSON.stringify(l.map(d=>[d.s,d.o,d.i,ctx(d)]));if(g==sig)return;sig=g;
    host.replaceChildren(...(l.length?[el('div',{className:'mdub mprose',role:'group',ariaLabel:'Dudas de lo dictado'},el('div',{className:'mhead'},el('small',{textContent:'Esto se puede escribir de dos formas. Elige la correcta:'}),el('button',{type:'button',className:'mok',textContent:'Está bien',onclick:()=>{live.forEach(d=>hid.add(d.k));live=[];done=[];draw()}})),
      ...l.map((d,n)=>{const[b,c]=ctx(d);return el('div',{},b?el('span',{textContent:b.trimEnd()}):null,sayOpts(d.o,d.i,i=>choose(cur[n],i)),c?el('span',{textContent:c.trimStart()}):null)}))]:[]));
  };
  area.addEventListener('input',()=>{if(!own){moved(true);draw()}});
  const wipe=old=>{
    if(wiped||!old.trim())return;wiped=true;
    toast('Empezamos de nuevo',()=>{dead=a!=null;dict_?.stop();done=live=said=[];write_(old,old.length);draw()});
  };
  const put=(t,end,parts)=>{
    if(dead){if(end){dead=false;a=null}return}
    lt=t;lp=parts;if(a==null){const s=area.selectionStart??area.value.length;a=area.value.slice(0,s);z=area.value.slice(area.selectionEnd??s);sel.clear();hid.clear();wiped=false}
    const seen={},l=(parts||[{t}]).map(p=>({...p}));let pre=a,post=z,st=said.filter(d=>d.s+d.len<=a.length);live=[];
    const cut=n=>{pre=pre.slice(0,n);live=live.filter(d=>d.s+d.len<=n)},last_=()=>{
      while(st.length&&st[st.length-1].s>=pre.trimEnd().length)st.pop();const c=st[st.length-1];
      if(c&&!pre.slice(c.s+c.len).trim()){st.pop();return cut(c.s)}
      cut(pre.replace(/(?:^|(?<=[.!?\n]))[^.!?\n]*[.!?\s]*$/,'').length);
    };
    l.forEach((p,n)=>{
      let s=p.t.trim(),cmd;const cmds=[];
      if(p.f||end){if(DEL0.test(s)){wipe(a+z);pre=post='';live=[];st=[];return}while(cmd=s.match(DEL1)){cmds.unshift(cmd);s=s.slice(0,cmd.index).replace(new RegExp('(?:^|[\\s,.])'+OOPS.replace(/ \)\*$/,' ?)*')+'$','iu'),'').trim()}}
      if(s){
        const cap=!pre||/[.!?\n]\s*$/.test(pre);let x=written(sayPlain(pre?' '+s:s)).replace(/^ +/,'');
        if(cap)x=x.replace(/^\p{Ll}/u,c=>c.toUpperCase());if(pre&&!/\s$/.test(pre)&&!/^[.,;:\n]/.test(x))x=' '+x;
        let out='',at=0;const from=pre.length;
        for(const d of sayDoubts(x,end&&n==l.length-1,cap)){
          const o=d.o.join('|');d.k=o+'#'+(seen[o]=(seen[o]||0)+1);const i=sel.get(d.k);out+=x.slice(at,d.s);at=d.s+d.len;if(i!=null)d.i=i;const w=d.o[d.i];if(!hid.has(d.k))live.push({...d,s:from+out.length,len:w.length});out+=w;
        }
        out+=x.slice(at);pre+=out;st.push({s:from,len:out.length});
      }
      for(const c of cmds)c[2]?last_():cut((c[1]?noChar:noWord)(pre).length);
    });
    st=st.map(d=>({...d,len:Math.min(d.len,pre.length-d.s)})).filter(d=>d.len>0);
    if(post&&pre&&!/\s$/.test(pre)&&!/^\s/.test(post))pre+=' ';
    ahead=pre;write_(pre+post,pre.length);if(end){done.push(...live);live=[];said=[...st,...said.filter(d=>d.s>=a.length&&post).map(d=>({...d,s:d.s+pre.length-a.length}))];a=null}draw();
  };
  // Los botones de borrar. Si se está dictando, lo ya oído se da por escrito para que no vuelva a aparecer
  put.edit=how=>{
    const v=area.value;if(!v)return;const c=area.selectionEnd||v.length,p=how=='all'?'':(how=='char'?noChar:noWord)(v.slice(0,c)),q=how=='all'?'':v.slice(c);
    done.push(...live);live=[];if(how=='all'){wiped=false;wipe(v);done=[];said=[]}
    if(a!=null){dead=true;try{dict_?.r?.stop()}catch(e){}}
    write_(p+q,p.length);said=said.filter(d=>d.s+d.len<=p.length);draw();
  };
  return put;
}
// Botones de borrar, a la vista debajo del asunto y encima del mensaje
const wipePad=(area,put,what)=>{const b=(t,how,tip)=>el('button',{type:'button',textContent:t,title:tip,onpointerdown:e=>e.preventDefault(),onclick:()=>put.edit(how)}),l=[b('Borrar palabra','word','Borrar la última palabra '+what),b('Borrar letra','char','Borrar la última letra '+what),b('Empezar de nuevo','all','Borrar todo '+what)],on=()=>l.forEach(x=>{x.disabled=!area.value});area.addEventListener('input',on);on();return el('div',{className:'mpad',role:'group',ariaLabel:'Borrar '+what},...l)};
function write(){
  if(!W)return mail();const w=W,n=begin('write',()=>W?write():mail());crumbs(w.thread&&w.reply?'Responder':'Correo nuevo');shown=[];lastPaint=null;$('cols').hidden=true;$('list').replaceChildren();say('');counts();agendaFill();
  const to=recips('Para',w.to,'Nombre o dirección'),cc=recips('Copia',w.cc),bcc=recips('Oculta',w.bcc),more_=el('button',{type:'button',className:'mcc',textContent:'Copia / Oculta',title:'Añadir copia o copia oculta',onclick:()=>{cc.box.hidden=bcc.box.hidden=false;more_.hidden=true}});
  cc.box.hidden=!w.cc.length;bcc.box.hidden=!w.bcc.length;more_.hidden=!cc.box.hidden&&!bcc.box.hidden;
  const sub=el('input',{value:w.subject,ariaLabel:'Asunto',placeholder:'Escribe el asunto',oninput:()=>{w.subject=sub.value;w.dirty=true}}),sdub=el('div',{className:'mdubs'}),adub=el('div',{className:'mdubs'}),sput=dictTo(sub,sdub),smic=micBtn('Dictar el asunto',sput);
  const grow=()=>{const y=$('scroll').scrollTop;area.style.height='auto';area.style.height=Math.max(PC?260:190,area.scrollHeight+4)+'px';$('scroll').scrollTop=y};
  const area=el('textarea',{value:w.body,ariaLabel:'Mensaje',placeholder:'Escribe aquí, o pulsa Dictar y habla',spellcheck:true,oninput:()=>{w.body=area.value;w.dirty=true;grow()}});area.lang='es';
  const aput=dictTo(area,adub),mic=micBtn('Dictar el mensaje',aput);if(mic){mic.classList.replace('ib','mb');mic.append(el('span',{textContent:'Dictar'}));new MutationObserver(()=>{mic.lastChild.textContent=mic.classList.contains('on')?'Parar':'Dictar'}).observe(mic,{attributes:true,attributeFilter:['class']})}
  const files=el('div',{className:'matt'}),drawF=()=>{files.hidden=!w.files.length;files.replaceChildren(...w.files.map((f,i)=>el('button',{type:'button',title:'Quitar '+f.name,onclick:()=>{w.files.splice(i,1);w.dirty=true;drawF()}},ic('clip'),el('span',{},el('b',{textContent:f.name}),el('small',{textContent:size(f.size)})),ic('close'))))};drawF();w.paint=drawF;
  const pickF=el('input',{type:'file',multiple:true,hidden:true,onchange:guard(()=>{const l=[...pickF.files];pickF.value='';fits([...w.files,...l]);w.files.push(...l);w.dirty=true;drawF()})});
  const ready=()=>{dict_?.stop();for(const r of[to,cc,bcc])if(!r.commit()){r.inp.focus();throw Error('la dirección «'+r.inp.value.trim()+'» no está completa')}};
  const send=mbtn('send','Enviar',async()=>{
    ready();const all=[...w.to,...w.cc,...w.bcc];if(!all.length){to.inp.focus();throw Error('falta a quién se envía')}const bad=all.find(p=>!MAILRE.test(p.e));if(bad)throw Error('la dirección «'+bad.e+'» no es correcta');fits(w.files);
    if((!w.subject.trim()||!w.body.trim()&&!w.files.length)&&!await ask('¿Enviar así?',!w.subject.trim()?'El correo no lleva asunto.':'El correo no lleva texto.',[['Enviar así',true]]))return;
    if(busy)throw Error('espera a que termine la tarea en curso ('+busy+')');
    form.inert=true;busy='Enviando el correo';$('job').hidden=false;progress('Enviando el correo…',0);
    try{
      if(w.draft){await post(w,'drafts/'+w.draft,'PUT');await gm('drafts/send',{id:w.draft})}else await post(w,'messages/send','POST');
    }finally{busy='';$('job').hidden=true;form.inert=false}
    meet(all,Date.now(),true);agendaSave();if(W==w)W=null;if(n==seq)await(pos>0?step(-1):mail());toast('Correo enviado a '+all.map(nameOf).slice(0,3).join(', ')+(all.length>3?' y '+(all.length-3)+' más':''));
  },'pri');
  const form=el('div',{className:'mform'},to.box,more_,cc.box,bcc.box,rowGo(el('div',{className:'mrec'},el('label',{},el('span',{textContent:'Asunto'})),el('div',{className:'mline'},sub),smic,smic?el('small',{className:'msay',textContent:DICHELP}):'',wipePad(sub,sput,'del asunto'),sdub),sub),
    el('div',{className:'mtools'},send,mic,mbtn('clip','Adjuntar',()=>attach(w,()=>pickF.click())),mic?el('small',{className:'msay',textContent:DICHELP}):''),wipePad(area,aput,'del mensaje'),adub,area,files,pickF,
    w.quote?el('details',{},el('summary',{textContent:'Mensaje anterior'}),el('label',{className:'c'},el('input',{type:'checkbox',checked:w.keep,onchange:e=>{w.keep=e.target.checked}}),' Incluirlo al final'),el('pre',{textContent:w.quote})):null,
    el('div',{className:'mtools'},mbtn('check','Guardar borrador',async()=>{ready();await draftSave()}),mbtn('trash','Descartar',async()=>{if(w.dirty&&!await ask('¿Descartar este correo?',w.draft?'Se pierden los cambios. El borrador guardado sigue en Borradores.':'Se pierde lo que has escrito.',[['Descartar',true]]))return;dict_?.stop();W=null;await(pos>0?step(-1):mail())})));
  // Con el clic ya terminado: si el cuadro se cerrase al apretar, lo de debajo se movería y el clic caería en otro sitio
  for(const t of['click','keyup'])form.addEventListener(t,e=>[to,cc,bcc].forEach(r=>r.away(e)));
  $('extra').replaceChildren(form);$('scroll').scrollTop=0;grow();
  if(PC)(w.to.length?area:to.inp).focus();area.setSelectionRange(w.reply?0:area.value.length,w.reply?0:area.value.length);
}
async function draftSave(quiet){
  const w=W;if(!w)return;fits(w.files);const r=await post(w,w.draft?'drafts/'+w.draft:'drafts',w.draft?'PUT':'POST');w.draft=r.id;w.dirty=false;if(!quiet)toast('Guardado en Borradores');
}

/* --- Formato de envío --- */
const b64out=u=>{let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode.apply(null,u.subarray(i,i+32768));return btoa(s)};
const u8=s=>new TextEncoder().encode(s),fold76=s=>s.replace(/.{76}/g,'$&\r\n');
// Sin saltos de línea: nadie puede colar cabeceras de más
const flat_=s=>String(s).replace(/[\r\n\0]+/g,' ').trim();
const enc_=s=>{s=flat_(s);if(/^[\x20-\x7e]*$/.test(s))return s;const out=[];let c='';for(const ch of s){if(u8(c+ch).length>42){out.push(c);c=''}c+=ch}out.push(c);return out.map(x=>'=?UTF-8?B?'+b64out(u8(x))+'?=').join('\r\n ')};
const addr_=l=>l.map(p=>{const e=flat_(p.e).replace(/[<>\s]/g,''),n=flat_(p.n||'');return n?(/^[\x20-\x7e]*$/.test(n)?'"'+n.replace(/["\\]/g,'\\$&')+'"':enc_(n))+' <'+e+'>':e}).join(',\r\n ');
async function mime(w){
  const mark_='=_tx_'+crypto.randomUUID().replace(/-/g,''),text=w.body.replace(/\s+$/,'')+(w.quote&&w.keep?'\n\n'+w.quote:''),h=[];
  if(w.to.length)h.push('To: '+addr_(w.to));if(w.cc.length)h.push('Cc: '+addr_(w.cc));if(w.bcc.length)h.push('Bcc: '+addr_(w.bcc));
  h.push('Subject: '+enc_(w.subject),'MIME-Version: 1.0');if(w.reply)h.push('In-Reply-To: '+flat_(w.reply),'References: '+flat_(w.refs||w.reply).split(/\s+/).join('\r\n '));
  const body='Content-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n'+fold76(b64out(u8(text.replace(/\r?\n/g,'\r\n'))))+'\r\n';
  if(!w.files.length)return h.join('\r\n')+'\r\n'+body;
  const out=[h.join('\r\n')+`\r\nContent-Type: multipart/mixed; boundary="${mark_}"\r\n\r\n--${mark_}\r\n`+body];
  for(const f of w.files){const t=/^[\w.+-]+\/[\w.+-]+$/.test(f.type)?f.type:'application/octet-stream',n=flat_(f.name),pc_=encodeURIComponent(n).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase());
    out.push(`--${mark_}\r\nContent-Type: ${t}\r\nContent-Transfer-Encoding: base64\r\nContent-Disposition: attachment; filename="${n.normalize('NFD').replace(/[^\x20-\x7e]|["\\]/g,'')||'adjunto'}"; filename*=UTF-8''${pc_}\r\n\r\n`+fold76(b64out(new Uint8Array(await f.arrayBuffer())))+'\r\n')}
  return out.join('')+`--${mark_}--\r\n`;
}
async function post(w,path,method){
  const raw=await mime(w),th=w.thread&&(w.reply||w.draft)?{threadId:w.thread}:{},d=path.startsWith('drafts');
  if(raw.length<3e6){const m={raw:btoa(raw).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''),...th};return gm(path,d?{message:m}:m,method)}
  const b='tx'+crypto.randomUUID().replace(/-/g,''),body=new Blob([`--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(d?{message:th}:th)}\r\n--${b}\r\nContent-Type: message/rfc822\r\n\r\n`,raw,`\r\n--${b}--`]);
  // Esta dirección de Gmail (la de los anexos grandes) hace su trabajo, pero contesta sin el permiso que Chrome exige para leer la respuesta,
  // y parece que ha fallado. Antes de dar un error se mira en Gmail si el correo ya está: si no, se acabaría mandando dos veces
  const seen=await upSeen(d);
  try{return await gmTry(()=>api(GM.replace('/gmail/','/upload/gmail/')+path+'?uploadType=multipart',{method,headers:{'Content-Type':'multipart/related; boundary='+b},body}))}
  catch(e){
    if(!e.lost)throw e;
    for(let i=0;i<8;i++){await sleep(i?2500:700);const r=await upFind(w,path,seen).catch(()=>null);if(r)return r}
    throw Error(d?'Google no ha confirmado que el borrador esté guardado. Mira en Borradores antes de repetirlo':'Google no ha confirmado el envío. Mira en Enviados si ha salido antes de volver a enviarlo');
  }
}
const upList=async d=>{const r=await gm(d?'drafts?maxResults=50':'messages?labelIds=SENT&maxResults=25');return d?(r.drafts||[]).map(x=>({id:x.id,m:x.message.id})):(r.messages||[]).map(x=>({id:x.id,m:x.id}))};
const upSeen=async d=>new Set((await upList(d)).map(x=>x.m));
async function upFind(w,path,seen){
  const d=path.startsWith('drafts'),old=path.split('/')[1],l=(await upList(d)).filter(x=>!seen.has(x.m));
  if(d)return l.find(x=>old?x.id==old:true);
  for(const x of l){const m=await gm(`messages/${x.id}?format=metadata&metadataHeaders=Subject`);if(flat_(headOf(m,'subject'))==flat_(w.subject))return x}
}

/* ---------- Descargas del PC (solo con el lanzador de Windows) ---------- */
async function pc(path){
  let r;try{r=await fetch('/pc/'+path,{method:'POST',headers:{'X-AppDrive':'1'}})}catch(e){throw Error('el programa de Teixugueiras_Drive en este PC está cerrado. Cierra la ventana y ábrela otra vez desde su icono')}
  if(r.status==404&&path.startsWith('descarga?'))throw Error('el archivo ya no está en Descargas');
  if(!r.ok)throw Error('no se puede leer la carpeta Descargas. Cierra Teixugueiras_Drive y ábrela otra vez desde su icono');
  return r;
}
if(PC)setInterval(()=>pc('vivo').catch(()=>{}),6e5);
const readPc=async x=>new File([await(await pc('descarga?n='+encodeURIComponent(x.name))).blob()],x.name,{type:x.type,lastModified:x.time});
const mark=x=>[x.name,x.size,x.time].join('|');
const sent=()=>{try{return new Set(JSON.parse(localStorage.sent||'[]'))}catch(e){return new Set()}};
/* Lista de carpetas de Drive para elegir destino */
async function pickFolder(title,label,fn){
  toast('Leyendo tus carpetas…');const l=(await everything()).filter(isDir).map(x=>({id:x.id,name:x.name,p:pathOf(x)+x.name})).sort((a,b)=>a.p.localeCompare(b.p,'es',{numeric:true}));$('toast').hidden=true;
  const dirs=[{id:root.id,name:root.name,p:root.name},...l],s=el('select',{size:10,ariaLabel:'Carpeta de destino'}),q=el('input',{type:'search',placeholder:'Filtrar carpetas'});
  const fill=()=>{s.replaceChildren(...dirs.filter(d=>fold(d.p).includes(fold(q.value))).slice(0,500).map(d=>new Option(d.p,d.id)));s.selectedIndex=0};q.oninput=fill;fill();
  dialog(title,[q,s,btn(label,async()=>{if(!s.value)throw Error('elige una carpeta');await fn(dirs.find(d=>d.id==s.value))})]);
}
async function downloads(){
  online();if(!root)throw Error('pulsa Conectar');
  const base=mode=='folder'&&here()?.id?here():root,marked=new Map(),box=el('div',{className:'pcl'}),q=el('input',{type:'search',placeholder:'Buscar en Descargas',ariaLabel:'Buscar en Descargas'}),only=el('input',{type:'checkbox'}),bs=[];let l=[];
  const paintPc=()=>{
    const done=sent(),v=l.filter(x=>(!only.checked||x.wa)&&fold(x.name).includes(fold(q.value)));
    box.replaceChildren(...v.map(x=>{
      const c=el('input',{type:'checkbox',checked:marked.has(x.name),ariaLabel:'Marcar '+x.name,onchange:()=>{c.checked?marked.set(x.name,x):marked.delete(x.name);label()}});
      return el('label',{className:'r'},c,picture({name:x.name,mimeType:x.type}),el('span',{},x.name,el('small',{textContent:[size(x.size),when(x.time),x.wa&&'WhatsApp',done.has(mark(x))&&'ya subido'].filter(Boolean).join(' · ')})),
        el('button',{type:'button',textContent:'Ver',onclick:guard(async e=>{if(x.size>BIG)throw Error('es demasiado grande para la vista previa');const f=await readPc(x);await view({name:x.name,mimeType:x.type,size:x.size,blob:f})})}));
    }));
    if(!v.length)box.append(para(only.checked?'No reconozco ningún archivo de WhatsApp. Desmarca la casilla para verlos todos.':l.length?'Ningún nombre coincide.':'La carpeta Descargas está vacía.'));
  };
  const label=()=>{const n=marked.size;bs[0].textContent=n?`Subir ${count(n,'archivo','archivos')} a «${base.name}»`:'Marca los archivos que quieras subir';bs.forEach(b=>{b.disabled=!n});bs[1].hidden=!n};
  const send=async to=>{
    const list=[...marked.values()],r=await run('Leyendo de Descargas',list,readPc);if(r.stopped)return;if(!r.ok.length)return report(r,'No se ha subido nada');
    const u=await upload(r.ok.map(([,file])=>({file,dirs:[]})),to),ok=new Set(u.ok.map(([i])=>i.file)),s=sent();
    r.ok.forEach(([x,f])=>{if(ok.has(f))s.add(mark(x))});localStorage.sent=JSON.stringify([...s].slice(-500));
    if(r.bad.length)toast(`No se ha podido leer «${r.bad[0][0].name}»: ${r.bad[0][1].message}`);
  };
  const load=async()=>{l=await(await pc('descargas')).json();for(const n of marked.keys())if(!l.some(x=>x.name==n))marked.delete(n);paintPc();label()};
  bs.push(btn('',()=>send(base)),btn('Elegir otra carpeta de Drive…',()=>pickFolder('¿A qué carpeta de Drive?','Subir aquí',send)));bs[0].className='pri';
  q.oninput=only.onchange=paintPc;await load();
  dialog('Descargas del PC',[para('Los archivos de la carpeta Descargas de este ordenador, del más nuevo al más antiguo. Al subirlos, los originales se quedan donde están.'),q,el('label',{className:'c'},only,'Solo los de WhatsApp'),box,...bs]);
  // Al volver de WhatsApp aparece lo que se acabe de descargar
  const again_=()=>{if($('dlg').open&&box.isConnected)load().catch(()=>{});else removeEventListener('focus',again_)};addEventListener('focus',again_);
}
/* ---------- Ajustes ---------- */
const THEMES=[['dark','Oscuro'],['black','Negro puro'],['light','Claro'],['auto','Como el sistema']];
const TONES={verde:['#72c7b2','#14594c'],azul:['#7fb2f5','#1d5bb0'],violeta:['#b79cf2','#6741b5'],rosa:['#ee95bd','#a8326b'],naranja:['#f0a868','#96500f'],gris:['#b5c0bd','#46524e']};
function theme(){
  const t=cfg.theme||'dark',m=t=='auto'?matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light':t,r=document.documentElement;
  r.dataset.theme=m;r.style.setProperty('--ac',(TONES[cfg.tone]||TONES.verde)[m=='light'?1:0]);$('side').hidden=!!cfg.noside&&wide();document.body.classList.toggle('noside',!!cfg.noside);document.body.classList.toggle('nophoto',!!cfg.nofoto||!$('photo').querySelector('img'));
  document.querySelector('meta[name=theme-color]').content={dark:'#141d1a',black:'#070a09',light:'#f7f9f8'}[m];
}
function settings(){
  const t=el('select');
  THEMES.forEach(o=>t.add(new Option(o[1],o[0])));t.value=cfg.theme||'dark';
  t.onchange=()=>{cfg.theme=t.value;saveCfg();theme()};
  const au=el('select');['Primera cuenta del navegador','Segunda cuenta','Tercera cuenta','Cuarta cuenta'].forEach((n,i)=>au.add(new Option(n,i)));au.value=cfg.au||0;au.onchange=()=>{cfg.au=+au.value;saveCfg()};
  const dots=el('div',{className:'dots'},...Object.entries(TONES).map(([k,c])=>{const d=el('button',{type:'button',title:k,ariaLabel:'Color '+k,className:(cfg.tone||'verde')==k?'on':'',onclick:()=>{cfg.tone=k;saveCfg();theme();[...dots.children].forEach(x=>x.classList.toggle('on',x==d))}});d.style.background=c[0];return d}));
  dialog('Ajustes',[el('label',{},'Aspecto',t),el('label',{},'Color'),dots,el('label',{},'Abrir documentos de Google con (cambia si sale «Acceso denegado»)',au)],'Listo');
}

/* ---------- Botones y arranque ---------- */
for(const[id,i]of[['ham','menu'],['back','left'],['fwd','right'],['up','up'],['sortb','sort'],['det','info']])$(id).append(ic(i));$('find').prepend(ic('search'));
$('login').onclick=$('again').onclick=guard(()=>login());
$('noauth').onclick=()=>{$('auth').hidden=true;stop=true;waiting?.ko(Error('la sesión no se ha renovado'));waiting=null};
$('back').onclick=guard(()=>step(-1));$('fwd').onclick=guard(()=>step(1));$('up').onclick=guard(up);$('det').onclick=info;
$('view').onclick=()=>toggle('grid')();$('sortb').onclick=e=>popup(sortMenu(),e.currentTarget);
/* Barra de abajo del móvil */
const openMenu=()=>{$('side').hidden=false;drawer(true)};
{const b=(id,i,t,f)=>{const x=el('button',{id,onclick:f},ic(i),el('span',{textContent:t}));$('dock').append(x);return x};
  b('d_menu','menu','Menú',()=>{closePop();openMenu()}).className='main_';b('d_home','home','Inicio',guard(()=>{online();return go([root])}));b('d_mail','mail','Correo',guard(mailGo)).append(el('b',{className:'mnum',hidden:true}));b('d_voz','mic','Voz',guard(voice));b('d_new','plus','Nuevo',e=>popup(newMenu(),e.currentTarget))}
$('ham').onclick=()=>{if(wide())toggle('noside',false)();else openMenu()};$('shade').onclick=()=>drawer(false);
$('exit').append(ic('power'),el('span',{textContent:'Salir'}));$('exit').onclick=guard(quit);
$('mic').append(ic('mic'));$('mic').onclick=guard(voice);
{const b=el('button',{id:'vgo',className:'go',title:'Busca hablando: di lo que necesitas y pulsa Buscar',onclick:guard(()=>{drawer(false);voice()})},el('b',{className:'dot'},ic('mic')),el('span',{},el('strong',{textContent:'Búsqueda por voz'}),el('small',{textContent:'Dilo y lo encuentra'})),el('em',{textContent:'★ TOP'}));b.setAttribute('role','menuitem');$('menubar').prepend(b);
  const m=el('button',{id:'mailb',className:'go',title:'Leer y enviar el correo de la comunidad',onclick:guard(()=>{drawer(false);return mailGo()})},ic('mail'),el('span',{textContent:'Correo'}),el('b',{className:'mnum',hidden:true}));m.setAttribute('role','menuitem');$('menubar').append(m);$('menubar').querySelector('[data-menu="Archivo"]').classList.add('on')} // Debajo de Ayuda, justo encima de «Correos preferentes»
let timer;$('q').oninput=()=>{clearTimeout(timer);timer=setTimeout(guard(()=>search()),300)};
$('q').onkeydown=e=>{if(e.key!='Enter'||e.isComposing)return;clearTimeout(timer);if(!PC)$('q').blur();guard(()=>search())()};
addEventListener('focus',()=>{freshDirs(6e4).catch(()=>{});mailCount()});
$('type').onchange=repaint;$('year').onchange=repaint;
// En el PC no hay cámara a mano: se eligen archivos, y pueden ser varios
$('cam').multiple=$('vid').multiple=PC;
$('cam').onchange=$('vid').onchange=guard(async e=>{const l=[...e.target.files];e.target.value='';await photoSave(l)});
for(const id of['file','dir'])$(id).onchange=guard(async e=>{const l=fromInput(e);e.target.value='';await upload(l)});
$('jobx').onclick=()=>{stop=true;$('jobt').textContent='Cancelando al acabar el archivo actual…'};
$('toastx').onclick=()=>{$('toast').hidden=true};
addEventListener('beforeunload',e=>{if(busy||V?.dirty||W?.dirty)e.preventDefault()});
addEventListener('pointerdown',e=>{if(!$('pop').hidden&&!$('pop').contains(e.target)&&!popFrom?.contains?.(e.target))closePop()});
addEventListener('resize',()=>{closePop();theme();if(V?.img)place()});
const hasFiles=e=>e.dataTransfer?.types.includes('Files')&&!inner(e);
addEventListener('dragover',e=>{if(hasFiles(e)){e.preventDefault();document.body.classList.add('drop')}});
addEventListener('dragleave',e=>{if(!e.relatedTarget)document.body.classList.remove('drop')});
addEventListener('drop',guard(async e=>{
  if(!hasFiles(e))return;e.preventDefault();document.body.classList.remove('drop');
  const entries=[...e.dataTransfer.items].map(i=>i.webkitGetAsEntry?.()).filter(Boolean),files=[...e.dataTransfer.files];
  await upload(await fromDrop(entries,files));
}));
const typing=e=>/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)&&e.target.type!='checkbox';
addEventListener('paste',guard(async e=>{
  if(typing(e)||$('dlg').open||V)return;const l=[...e.clipboardData.files];if(!l.length)return paste();
  e.preventDefault();const now=new Date(),day=now.toLocaleDateString('sv')+' '+now.toLocaleTimeString('es',{hour12:false}).replaceAll(':','.');
  await upload(l.map(f=>({file:f.name=='image.png'?new File([f],`Captura ${day}.png`,{type:f.type,lastModified:Date.now()}):f,dirs:[]})));
}));
function arrow(e){
  const l=[...$('list').querySelectorAll('.n')];if(!l.length)return;const i=l.indexOf(document.activeElement),grid=$('list').classList.contains('grid');let w=1;
  if(grid){const y=l[0].getBoundingClientRect().top;w=Math.max(1,l.findIndex(b=>b.getBoundingClientRect().top>y+4));if(l.at(-1).getBoundingClientRect().top<=y+4)w=l.length}
  else if(/Left|Right/.test(e.key))return;
  e.preventDefault();const d={ArrowDown:w,ArrowUp:-w,ArrowRight:1,ArrowLeft:-1}[e.key],n=l[i<0?0:Math.max(0,Math.min(l.length-1,i+d))];n.focus();n.scrollIntoView({block:'nearest'});
}
addEventListener('keydown',e=>{
  if($('dlg').open||!$('pop').hidden)return;const k=e.key.toLowerCase(),ctrl=e.ctrlKey||e.metaKey,ed=mode!='saved'&&mode!='trash';
  if(V){
    if(typing(e)||e.target.tagName=='VIDEO'||e.target.tagName=='AUDIO')return;
    if(V.play&&k!='arrowright'&&k!='arrowleft'){e.preventDefault();return playing(false)}
    const f={arrowleft:()=>turn(-1),arrowright:()=>turn(1),'+':()=>zoom(1.4),'-':()=>zoom(1/1.4),r:()=>rotate(),' ':()=>V.img&&playing(true)}[k];if(f&&!ctrl&&(k!=' '||e.target.tagName!='BUTTON')){e.preventDefault();guard(f)()}return;
  }
  if(ctrl&&k=='k'){e.preventDefault();return palette()}
  if(typing(e))return;
  const run_=f=>{e.preventDefault();guard(f)()};
  if(ctrl){if(k=='z')run_(undoLast);else if(k=='a')run_(()=>pickAll(true));else if(k=='x'&&sel.size)run_(()=>take(true));else if(k=='c'&&sel.size&&!String(getSelection()))run_(()=>take(false));return}
  if(e.altKey){if(k=='arrowleft')run_(()=>step(-1));else if(k=='arrowright')run_(()=>step(1));return}
  if(k.startsWith('arrow'))arrow(e);else if(k=='/')run_(()=>$('q').focus());else if(k=='?')run_(keys);else if(k=='backspace'&&mode)run_(up);else if(k=='escape')clearSel();
  else if(k=='delete'&&sel.size&&ed)run_(()=>trash(chosen()));else if(k=='f2'&&sel.size&&ed)run_(()=>rename(chosen()));else if(k=='m'&&sel.size&&ed)run_(()=>move(chosen()));
  else if(k=='n'&&e.shiftKey)run_(newFolder);else if(k=='u')run_(pickFiles);else if(k=='v')run_(toggle('grid'));else if(k=='i')run_(info);else if(k=='f')run_(full);else if(k=='r')run_(reload);
});
function loadGoogle(){
  if(window.google?.accounts)return;
  document.head.append(el('script',{src:'https://accounts.google.com/gsi/client',async:true}));
}
{const im=$('photo').querySelector('img'),off=()=>{im.remove();theme()};if(im.complete&&!im.naturalWidth)off();else im.onerror=off}
theme();matchMedia('(prefers-color-scheme:dark)').onchange=theme;side();
loadGoogle();addEventListener('online',loadGoogle);
/* En el móvil, Chrome avisa cuando la app se puede instalar: se ofrece con un botón */
const install_=el('button',{className:'inst',hidden:true,textContent:'Instalar en este dispositivo'});
addEventListener('beforeinstallprompt',e=>{if(PC)return;e.preventDefault();install_.hidden=false;install_.onclick=guard(async()=>{install_.hidden=true;await e.prompt()})});
addEventListener('appinstalled',()=>{install_.hidden=true;toast('Instalada. Ábrela desde su icono.')});
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
/* En el PC, si el programa no está en marcha, el navegador enseña la última copia guardada, que puede ser antigua */
if(PC)fetch('/pc/vivo',{method:'POST',headers:{'X-AppDrive':'1'}}).catch(()=>dialog('Puede que esta copia sea antigua',[para('La has abierto desde el navegador, y así sale la última copia guardada en este ordenador. Pueden faltar mejoras.'),para('Ciérrala y ábrela con el icono Teixugueiras_Drive del escritorio.')],'Seguir con esta copia'));
try{const t=JSON.parse(sessionStorage.tk||'null');if(t&&t.client==cfg.client&&t.expires>Date.now()){token=t.token;expires=t.expires;mailOn=!!t.mail;wipeOn=!!t.wipe;$('login').hidden=true}}catch(e){}
if(cfg.email)idxLoad();
if(!navigator.onLine)guard(saved)();
else if(valid())guard(start)();
else blank('folder',cfg.email?'Conecta tu cuenta para ver tus archivos.':'Pulsa Conectar y entra con la cuenta de Google de la comunidad.',el('button',{className:'pri',textContent:'Conectar',onclick:guard(()=>login())}),install_);
$('home_').onclick=guard(()=>{online();return go([root])});APART.forEach(a=>{$('in_'+a.k).onclick=guard(()=>toggleApart(a))});$('in_wide').onclick=guard(toggleWide);
