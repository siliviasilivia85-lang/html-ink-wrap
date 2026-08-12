import {
  HTML_INK_MARKER,
  HTML_INK_RUNTIME,
  HTML_INK_SCHEMA_VERSION,
  HTML_INK_STYLE,
  serializeEmbeddedData,
} from './runtime-assets.mjs'

const TOOL_SCRIPT = String.raw`
(()=>{
'use strict';
const assets=JSON.parse(document.getElementById('tool-assets').textContent||'{}');
const fileInput=document.getElementById('source-file');
const drop=document.getElementById('drop-zone');
const titleInput=document.getElementById('lesson-title');
const selectorInput=document.getElementById('page-selector');
const downloadButton=document.getElementById('download-output');
const fileNameNode=document.getElementById('file-name');
const resultNode=document.getElementById('result');
const warningsNode=document.getElementById('warnings');
let sourceFile=null;
let sourceText='';
const safeJson=(value)=>JSON.stringify(value).replace(/</g,'\\u003c').replace(/>/g,'\\u003e').replace(/&/g,'\\u0026').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
const normalizeId=(value)=>String(value||'lesson').normalize('NFKC').trim().toLowerCase().replace(/[^a-zA-Z0-9\u3400-\u9fff._-]+/g,'-').replace(/^-+|-+$/g,'').slice(0,100)||'lesson';
const sourceHash=(text)=>{let a=2166136261,b=2246822507;for(let index=0;index<text.length;index++){const code=text.charCodeAt(index);a=Math.imul(a^code,16777619);b=Math.imul(b^code,3266489909)}return(a>>>0).toString(16).padStart(8,'0')+(b>>>0).toString(16).padStart(8,'0')};
const inspect=(html)=>{const warnings=[];if(!/<html[\s>]/i.test(html))warnings.push('没有找到完整的网页结构，请先确认源课件能独立打开。');if(/<meta[^>]+http-equiv\s*=\s*["']?content-security-policy/i.test(html))warnings.push('源课件设置了内容安全限制，可能会阻止书写功能；工具不会擅自改动它。');if(/(?:src|href)\s*=\s*["']https?:\/\//i.test(html)||/url\(\s*["']?https?:\/\//i.test(html))warnings.push('源课件仍引用网络图片、字体或脚本；这些内容断网时可能无法显示。');return warnings};
const wrap=(html)=>{if(html.includes('data-html-ink-wrap="'+assets.marker+'"')||html.includes("data-html-ink-wrap='"+assets.marker+"'"))return{html:html,changed:false,warnings:['这个文件已经可以书写，没有重复处理。']};const title=(titleInput.value.trim()||sourceFile.name.replace(/\.[^.]+$/,'')||'课件').slice(0,160),documentId=normalizeId(title),hash=sourceHash(html),config={schemaVersion:assets.schemaVersion,documentId:documentId,sourceHash:hash,title:title,pageSelector:selectorInput.value.trim().slice(0,240)},state={schemaVersion:assets.schemaVersion,documentId:documentId,sourceHash:hash,updatedAt:null,pages:{}},scriptOpen='<scr'+'ipt',scriptClose='</scr'+'ipt>',payload='<style id="html-ink-style">'+assets.style+'</style><meta data-html-ink-wrap="'+assets.marker+'">'+scriptOpen+' id="html-ink-config" type="application/json">'+safeJson(config)+scriptClose+'>'+scriptOpen+' id="html-ink-data" type="application/json">'+safeJson(state)+scriptClose+'>'+scriptOpen+' id="html-ink-runtime">'+assets.runtime+scriptClose+'>';return{html:/<\/body\s*>/i.test(html)?html.replace(/<\/body\s*>/i,payload+'</body>'):html+payload,changed:true,warnings:inspect(html)}};
const setWarnings=(warnings)=>{warningsNode.replaceChildren();for(const warning of warnings){const item=document.createElement('li');item.textContent=warning;warningsNode.append(item)}warningsNode.hidden=!warnings.length};
const loadFile=async(file)=>{if(!file)return;if(!/\.html?$/i.test(file.name)){resultNode.textContent='请选择 .html 或 .htm 文件。';resultNode.dataset.tone='error';return}sourceFile=file;sourceText=await file.text();titleInput.value=file.name.replace(/\.[^.]+$/,'');fileNameNode.textContent=file.name+' · '+Math.max(1,Math.round(file.size/1024))+' KB';drop.classList.add('has-file');downloadButton.disabled=false;const warnings=inspect(sourceText);setWarnings(warnings);resultNode.textContent=warnings.length?'课件已经读入，请查看下方提醒后生成。':'课件已经读入，可以生成可书写版本。';resultNode.dataset.tone=warnings.length?'warn':'ok'};
fileInput.addEventListener('change',()=>loadFile(fileInput.files&&fileInput.files[0]));
for(const name of ['dragenter','dragover'])drop.addEventListener(name,event=>{event.preventDefault();drop.classList.add('is-dragging')});
for(const name of ['dragleave','drop'])drop.addEventListener(name,event=>{event.preventDefault();drop.classList.remove('is-dragging')});
drop.addEventListener('drop',event=>loadFile(event.dataTransfer&&event.dataTransfer.files&&event.dataTransfer.files[0]));
downloadButton.addEventListener('click',()=>{if(!sourceFile)return;const output=wrap(sourceText),base=sourceFile.name.replace(/\.[^.]+$/,'')||'课件',anchor=document.createElement('a'),url=URL.createObjectURL(new Blob([output.html],{type:'text/html;charset=utf-8'}));anchor.href=url;anchor.download=base+'-可书写.html';document.body.append(anchor);anchor.click();anchor.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);setWarnings(output.warnings);resultNode.textContent=output.changed?'可书写课件已经生成并开始下载。':'这个课件已经有书写层，已下载原文件。';resultNode.dataset.tone='ok'});
})();
`

const TOOL_STYLE = String.raw`
*{box-sizing:border-box}html{min-height:100%;background:#f1ecdf;color:#302b25;font-family:system-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif}body{margin:0;min-height:100vh;background:radial-gradient(circle at 16% 8%,#fffdf6 0,transparent 34%),#f1ecdf}.shell{width:min(880px,calc(100% - 32px));margin:0 auto;padding:56px 0 80px}.eyebrow{margin:0 0 12px;color:#806b51;font-size:13px;font-weight:700;letter-spacing:.15em}.title{max-width:720px;margin:0;color:#27231f;font-family:"Songti SC","Noto Serif SC",serif;font-size:clamp(34px,6vw,58px);font-weight:700;line-height:1.08;letter-spacing:-.035em}.lead{max-width:670px;margin:20px 0 34px;color:#6b6257;font-size:17px;line-height:1.8}.card{padding:24px;border:1px solid #d7cfbf;border-radius:22px;background:#fffdf8d9;box-shadow:0 18px 60px #66543c19;backdrop-filter:blur(12px)}.drop{display:grid;place-items:center;min-height:250px;padding:30px;border:1.5px dashed #b7a88f;border-radius:17px;background:#f7f2e8;cursor:pointer;transition:.18s ease}.drop:hover,.drop.is-dragging{border-color:#765e42;background:#f1e8d8;transform:translateY(-2px)}.drop.has-file{border-style:solid;background:#f4efe3}.drop-icon{display:grid;place-items:center;width:58px;height:58px;margin-bottom:16px;border-radius:18px;background:#765e42;color:#fff;font-size:27px}.drop strong{font-size:20px}.drop p{margin:9px 0 0;color:#756b5e;text-align:center;line-height:1.65}.drop input{position:absolute;width:1px;height:1px;opacity:0}.fields{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-top:18px}.field{display:grid;gap:7px;color:#62594e;font-size:14px;font-weight:600}.field input{width:100%;height:44px;padding:0 13px;border:1px solid #d2cabb;border-radius:11px;background:#fff;color:#302b25;font:15px inherit}.field input:focus{outline:2px solid #937b5a55;border-color:#8d7554}.actions{display:flex;align-items:center;gap:14px;margin-top:20px}.primary{min-height:48px;padding:0 20px;border:0;border-radius:12px;background:#6e573c;color:#fff;font-size:16px;font-weight:700;cursor:pointer}.primary:disabled{background:#bcb3a7;cursor:not-allowed}.result{margin:0;color:#6d6459;line-height:1.55}.result[data-tone=ok]{color:#3f6d43}.result[data-tone=warn]{color:#8b641e}.result[data-tone=error]{color:#a23d35}.warnings{margin:16px 0 0;padding:14px 16px 14px 34px;border-radius:12px;background:#fbefd5;color:#76571e;line-height:1.7}.warnings[hidden]{display:none}.privacy{display:flex;gap:12px;margin-top:22px;padding-top:18px;border-top:1px solid #e2dbce;color:#746b5f;font-size:14px;line-height:1.65}.privacy strong{color:#3b352e}.foot{margin:22px 4px 0;color:#81786d;font-size:13px;line-height:1.7}@media(max-width:680px){.shell{width:min(100% - 20px,880px);padding-top:28px}.card{padding:15px;border-radius:17px}.drop{min-height:220px}.fields{grid-template-columns:1fr}.actions{align-items:stretch;flex-direction:column}.primary{width:100%}}
`

export function createOfflineToolHtml() {
  const assets = serializeEmbeddedData({
    marker: HTML_INK_MARKER,
    schemaVersion: HTML_INK_SCHEMA_VERSION,
    style: HTML_INK_STYLE,
    runtime: HTML_INK_RUNTIME,
  })
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
  <title>HTML 课件书写工具</title>
  <style>${TOOL_STYLE}</style>
</head>
<body>
  <main class="shell">
    <p class="eyebrow">HTML INK WRAP · 完全离线</p>
    <h1 class="title">给课件铺一张<br>可以保存的透明纸</h1>
    <p class="lead">选择一个 HTML 课件，生成的新文件可以讲课、手写、强调、遮挡答案，并把批注一起保存。课件只在当前设备里处理，不会上传。</p>
    <section class="card" aria-label="生成可书写课件">
      <label id="drop-zone" class="drop" for="source-file">
        <span class="drop-icon" aria-hidden="true">＋</span>
        <strong>把 HTML 课件拖到这里</strong>
        <p id="file-name">或者点这里选择 .html 文件</p>
        <input id="source-file" type="file" accept="text/html,.html,.htm">
      </label>
      <div class="fields">
        <label class="field">课件名称<input id="lesson-title" type="text" maxlength="160" placeholder="例如：函数的三种表示方法"></label>
        <label class="field">每页的页面标记（可不填）<input id="page-selector" type="text" maxlength="240" placeholder="例如：.slide 或 [data-page]"></label>
      </div>
      <div class="actions">
        <button id="download-output" class="primary" type="button" disabled>生成并下载可书写课件</button>
        <p id="result" class="result" aria-live="polite">选择课件后即可生成。</p>
      </div>
      <ul id="warnings" class="warnings" hidden></ul>
      <div class="privacy"><span aria-hidden="true">◌</span><div><strong>源课件不会在工具页里运行。</strong><br>这里仅按文字读取并加入书写能力。打开生成文件时，原课件自身的内容和互动才会运行。</div></div>
    </section>
    <p class="foot">提醒：如果源课件依赖在线图片、字体或脚本，本工具不会自动下载它们。想要真正断网使用，请先确保原课件本身就是单文件或已内嵌素材。</p>
  </main>
  <script id="tool-assets" type="application/json">${assets}</script>
  <script>${TOOL_SCRIPT}</script>
</body>
</html>`
}
