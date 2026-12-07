/* Public link previews. No note text is sent to these services. */
(function(root){
  'use strict';
  function publicUrl(value){
    try {
      const u=new URL(value), h=u.hostname.toLowerCase();
      if(!['http:','https:'].includes(u.protocol)||u.username||u.password||!h.includes('.')||h.includes(':')||/^(localhost|127\.|10\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h)||/\.(local|localhost|internal)$/.test(h))return '';
      return u.href;
    }catch{return '';}
  }
  function youtubeId(value){
    const safe=publicUrl(value);if(!safe)return '';
    const u=new URL(safe), h=u.hostname.toLowerCase();let id='';
    if(h==='youtu.be')id=u.pathname.split('/')[1];
    else if(['youtube.com','www.youtube.com','m.youtube.com','music.youtube.com','www.youtube-nocookie.com'].includes(h))id=u.searchParams.get('v')||u.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)/)?.[1]||'';
    return /^[\w-]{11}$/.test(id)?id:'';
  }
  async function lookup(value,fetcher=root.fetch?.bind(root)){
    const url=publicUrl(value);if(!url)throw Error('Usa uma ligação pública http ou https.');
    if(/\.(png|jpe?g|webp|gif|avif)(?:$|[?#])/i.test(url))return {title:'',image:url};
    const id=youtubeId(url), fallback=id?'https://i.ytimg.com/vi/'+id+'/hqdefault.jpg':'';
    const parsed=new URL(url), isPost=/(^|\.)instagram\.com$/i.test(parsed.hostname)&&/^\/p\/[^/]+\/?$/.test(parsed.pathname);
    if(isPost){
      const canonical='https://www.instagram.com'+parsed.pathname.replace(/\/?$/,'/');
      const endpoint=new URL('https://api.microlink.io/');
      endpoint.searchParams.set('url',canonical);
      const selector='article img[src], main article img[src]';
      for(const [field,sel,attr,type] of [
        ['postImage',selector,'src','image'],
        ['postSrcset',selector,'srcset','string'],
        ['ogImage','meta[property="og:image"]','content','image'],
        ['twitterImage','meta[name="twitter:image"]','content','image']
      ]){
        endpoint.searchParams.set('data.'+field+'.selector',sel);
        endpoint.searchParams.set('data.'+field+'.attr',attr);
        endpoint.searchParams.set('data.'+field+'.type',type);
      }
      const candidates=new Map();let title='';
      const add=(value,width=0)=>{
        const safe=publicUrl(value?.url||value);if(!safe)return;
        const u=new URL(safe), stp=u.searchParams.get('stp')||'';
        const cropped=/(?:^|_)c\d+\.\d+\.\d+\.\d+[a-z]?(?:_|$)/i.test(stp);
        const size=stp.match(/(?:^|_)s(\d+)x(\d+)/i);
        const score=(cropped?-100000:0)+Math.min(10000,Number(width)||Number(size?.[1])||0);
        if(!candidates.has(safe)||candidates.get(safe).score<score)candidates.set(safe,{image:safe,cropped,score});
      };
      const collect=async address=>{
        const response=await fetcher(address,{signal:AbortSignal.timeout(12000),referrerPolicy:'no-referrer',credentials:'omit'});
        if(!response.ok)throw Error('Serviço indisponível');
        const json=await response.json();if(json.status!=='success')throw Error('Sem metadados');
        const data=json.data||{};title=title||String(data.title||'').slice(0,500);
        for(const item of [data.postImage,data.ogImage,data.twitterImage,data.image])add(item,item?.width);
        const srcset=typeof data.postSrcset==='string'?data.postSrcset:'';
        for(const match of srcset.matchAll(/(https?:\/\/[^\s,]+)\s+(\d+)(?:w|x)(?:\s*,|$)/g))add(match[1],Number(match[2]));
      };
      try{await collect(endpoint.href);}catch{}
      if(![...candidates.values()].some(c=>!c.cropped)){
        try{await collect('https://api.microlink.io/?url='+encodeURIComponent(canonical));}catch{}
      }
      for(const candidate of [...candidates.values()].sort((a,b)=>b.score-a.score).slice(0,8)){
        try{await validateImage(candidate.image,root.Image,5000);return {title,image:candidate.image,cropped:candidate.cropped};}catch{}
      }
      throw Error('Não foi possível obter uma capa do Instagram. Podes indicar manualmente o endereço de uma imagem completa.');
    }
    try {
      const endpoint=id?'https://www.youtube.com/oembed?format=json&url='+encodeURIComponent(url):'https://api.microlink.io/?url='+encodeURIComponent(url);
      const response=await fetcher(endpoint,{signal:AbortSignal.timeout(12000),referrerPolicy:'no-referrer',credentials:'omit'});
      if(!response.ok)throw Error('Serviço indisponível');
      const json=await response.json();
      if(!id&&json.status!=='success')throw Error('Sem metadados');
      const data=id?json:json.data||{};
      return {title:String(data.title||'').slice(0,500),image:publicUrl(id?data.thumbnail_url:(data.image?.url||data.image))||fallback};
    }catch(error){if(fallback)return {title:'',image:fallback};throw Error('Não foi possível obter a capa. O site pode bloquear a consulta ou o serviço ter atingido o limite. Podes tentar novamente ou indicar uma imagem.');}
  }
  function validateImage(value,ImageClass=root.Image,timeoutMs=12000){
    const url=publicUrl(value);
    if(!url)return Promise.reject(Error('O endereço encontrado não é uma imagem pública válida.'));
    return new Promise((resolve,reject)=>{
      const img=new ImageClass();let timer;
      const finish=(ok)=>{clearTimeout(timer);img.onload=img.onerror=null;ok?resolve(url):reject(Error('O endereço da capa existe, mas a imagem não carregou. Pode ter expirado ou o site pode bloquear imagens externas.'));};
      img.referrerPolicy='no-referrer';
      img.onload=()=>finish(img.naturalWidth>0&&img.naturalHeight>0);
      img.onerror=()=>finish(false);
      timer=setTimeout(()=>finish(false),timeoutMs);img.src=url;
    });
  }
  const api={publicUrl,youtubeId,lookup,validateImage};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.GNotesMetadata=api;
})(typeof window!=='undefined'?window:globalThis);
