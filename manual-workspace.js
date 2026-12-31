/* The public page fetches employee information only through authenticated DY actions. */
function mwNode(tag, text, cls) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}
function mwButton(text, click, cls) {
  const button = mwNode('button', text, cls || 'btn');
  button.type = 'button';
  button.onclick = click;
  return button;
}
function setupDirectory() {
  document.title = '직원 주소록 · DY 시스템';
  document.body.classList.add('directory-mode');
  document.querySelector('.logo b').textContent = '직원 주소록';
  const main = document.querySelector('#main');
  main.innerHTML = '<div class="directory-head"><a href="guide.html">매뉴얼</a><h1>직원 주소록</h1></div><form class="directory-form"><label for="employeeQuery">이름, 연락처, 이메일 또는 주소</label><div><input id="employeeQuery" type="search" maxlength="120" autocomplete="off"><button class="btn pri">검색</button></div></form><p class="directory-status" role="status"></p><div class="directory-results"><table><thead><tr><th scope="col">이름</th><th scope="col">연락처</th><th scope="col">이메일</th><th scope="col">주소</th></tr></thead><tbody></tbody></table></div>';
  const form = main.querySelector('form'), query = form.querySelector('input');
  const status = main.querySelector('[role=status]'), body = main.querySelector('tbody');
  const normalize = text => mwNormalized(text).toLowerCase().replace(/[\s()\-]/g,'');
  let rows = [], generation = 0;
  function renderRows() {
    const words = query.value.split(/\s+/).map(normalize).filter(Boolean);
    let count = 0;
    for (const row of rows) {
      row.element.hidden = !words.every(word => row.values.some(v => v.includes(word)));
      if (!row.element.hidden) count++;
    }
    status.textContent = count ? count+'명' : '검색 결과가 없습니다.';
  }
  function clear() {
    generation++;
    rows = [];
    body.replaceChildren();
    query.value = '';
    status.textContent = '';
  }
  async function load() {
    clear();
    const ticket = generation;
    const user = auth();
    if (!user) { needLogin('직원 주소록은 DY 시스템에 로그인한 뒤 이용할 수 있습니다.'); return; }
    status.textContent = '직원 목록을 확인하는 중…';
    try {
      const data = await be('guideContacts', {list:true});
      if (ticket !== generation || auth()?.token !== user.token) return;
      rows = data.map(record => {
        const element = mwNode('tr');
        const values = ['name','phone','email','address'].map(key => record[key] || '');
        values.forEach(value => element.append(mwNode('td', value || '미등록')));
        body.append(element);
        return {element,values:values.map(normalize)};
      });
      renderRows();
    } catch (e) {
      if (ticket !== generation) return;
      status.textContent = e.message+' ';
      status.append(mwButton('다시 시도',load));
    }
  }
  form.onsubmit = event => { event.preventDefault(); if (rows.length) renderRows(); };
  query.oninput = () => { if (rows.length) renderRows(); };
  document.querySelector('#homeBtn').onclick = () => {query.value=''; if(rows.length)renderRows(); query.focus();};
  window.addEventListener('pagehide', clear);
  window.addEventListener('pageshow', event => { if(event.persisted)load(); });
  load();
}
let mwNoteMode = false;
function mwNormalized(text) {return String(text || '').normalize('NFKC').replace(/\s+/g,' ').trim();}
function mwLocate(anchor, blocks) {
  if (!anchor) return null;
  const matches = blocks.filter(b=>b.anchor.quote===anchor.quote);
  if (matches.length===1) return matches[0];
  const scoped = matches.filter(b=>b.anchor.before===anchor.before && b.anchor.after===anchor.after);
  if (scoped.length===1) return scoped[0];
  return scoped.find(b=>anchor.layout && b.anchor.layout===anchor.layout && b.anchor.position===anchor.position) || null;
}
function setupManualNotes(section) {
  const toggle = document.querySelector('#personalManual'), doc = document.querySelector('#doc');
  const tray = mwNode('aside',undefined,'mw-tools');
  tray.hidden = true;
  tray.setAttribute('aria-label','나만의 매뉴얼 모드');
  doc.before(tray);
  const message = mwNode('span','', 'mw-status');
  message.setAttribute('role','status');
  const pins = mwNode('div');
  tray.append(message,pins);
  const elements = Array.from(doc.querySelectorAll(':scope > h3,:scope > h4,:scope > h5,:scope > .ln,.tbl td,.tbl th')).filter(el=>mwNormalized(el.textContent));
  const blocks = elements.map(el=>({el,anchor:{quote:mwNormalized(el.textContent),before:'',after:''}}));
  // An ordinal is safe only inside exactly the same paragraph sequence.
  let fingerprint = 2166136261;
  const layoutText = JSON.stringify(blocks.map(b=>b.anchor.quote));
  for (let i=0;i<layoutText.length;i++) fingerprint=Math.imul(fingerprint^layoutText.charCodeAt(i),16777619);
  for (const [i,b] of blocks.entries()) {
    b.anchor.layout=layoutText.length+'-'+(fingerprint>>>0);
    b.anchor.position=i;
    b.anchor.before = (blocks[i-1]?.anchor.quote || '').slice(-180);
    b.anchor.after = (blocks[i+1]?.anchor.quote || '').slice(0,180);
  }
  // Also allow a note on a section containing only an illustration.
  const head = document.querySelector('.secHead h1');
  blocks.push({el:head,anchor:{quote:'[조항 전체]',before:'',after:''}});
  let notes = [], generation = 0, opened = null;
  function close() { if (opened) { opened.remove(); opened=null; } }
  function pin(block, roots, unresolved) {
    const button = mwButton(unresolved ? '이전 문단 메모 · '+roots.length : roots.length ? '메모 '+roots.length : '+ 메모',
      () => bubble(button, block, roots, unresolved),'mw-pin');
    button.setAttribute('aria-label',(block?.anchor.quote || '이전 문단').slice(0,65)+' · '+button.textContent);
    if (unresolved) pins.append(button);
    else block.el.append(button);
  }
  function draw() {
    close();
    doc.querySelectorAll('.mw-pin').forEach(b=>b.remove());
    head.querySelectorAll('.mw-pin').forEach(b=>b.remove());
    pins.replaceChildren();
    const roots=notes.filter(n=>!n.parent), groups=new Map(), lost=[];
    for(const root of roots){
      const found=mwLocate(root.anchor,blocks);
      if(!found){lost.push(root);continue;}
      if(!groups.has(found))groups.set(found,[]);
      groups.get(found).push(root);
    }
    blocks.forEach(b=>pin(b,groups.get(b)||[],false));
    if(lost.length) pin(null,lost,true);
    message.textContent='문단 옆의 메모를 누르면 직원들과 노하우를 공유할 수 있습니다.';
  }
  async function refresh(){
    const ticket=++generation;
    message.textContent='공유 메모를 불러오는 중…';
    try {
      const data=await be('guideNotes',{section:section.id});
      if(ticket!==generation || !toggle.isConnected || !mwNoteMode)return;
      notes=data; draw();
    } catch(e){
      if(ticket!==generation || !toggle.isConnected)return;
      message.textContent=e.message+' ';
      pins.replaceChildren(mwButton('다시 시도',refresh));
    }
  }
  function bubble(trigger, block, roots, unresolved) {
    close();
    const panel = mwNode('section',undefined,'mw-balloon');
    panel.setAttribute('role','dialog');
    panel.setAttribute('aria-label','공유 메모');
    // Keep the balloon in its section so navigation removes it and outstanding replies cannot repaint another section.
    tray.append(panel); opened=panel;
    const top=mwNode('div',undefined,'mw-title');
    top.append(mwNode('strong','공유 메모'),mwButton('닫기',()=>{close();trigger.focus();},'mw-text'));
    panel.append(top);
    const detail=mwNode('div'), editor=mwNode('div');
    panel.append(detail,editor);
    function compose(target, parent, move) {
      editor.replaceChildren();
      const form=mwNode('form'), field=mwNode('textarea');
      const title=move?'연결할 문단':target?'메모 수정':parent?'답글 작성':'새 메모';
      const label=mwNode('label',title);
      const picker=mwNode('select');
      if(move) {
        picker.append(new Option('문단을 선택하세요',''));
        blocks.forEach((b,i)=>picker.append(new Option(b.anchor.quote.slice(0,90),String(i))));
        picker.required=true; label.append(picker);
      } else {
        field.value=target?.text || ''; field.required=true; field.maxLength=3000; field.rows=3; label.append(field);
      }
      const submit=mwNode('button','저장','btn pri'), info=mwNode('span','', 'mw-status');
      info.setAttribute('role','status');
      const op=crypto.randomUUID();
      form.append(label,submit,info); editor.append(form);
      form.onsubmit=async e=>{
        e.preventDefault();
        const text=move ? target.text : field.value.trim();
        if(!text || submit.disabled)return;
        submit.disabled=true;info.textContent='저장 중…';
        const args={section:section.id,text,op};
        if(target){args.id=target.id;args.base=target.version;}
        if(parent)args.parent=parent.id;
        if(move)args.anchor=blocks[Number(picker.value)].anchor;
        else if(!parent&&!target)args.anchor=block.anchor;
        try {
          const saved=await be('guideNoteSave',args);
          if(!panel.isConnected)return;
          const existing=notes.findIndex(n=>n.id===saved.id);
          if(existing<0)notes.push(saved);else notes[existing]=saved;
          draw();
          const found=move?mwLocate(saved.anchor,blocks):block;
          const next=found?.el.querySelector('.mw-pin') || pins.querySelector('.mw-pin');
          next?.click();
        } catch(err){
          if(!panel.isConnected)return;
          info.textContent=err.message;
          if(err.code==='CONFLICT'){
            const draft=field.value;
            const reload=mwButton('최신본 확인',async()=>{
              try{
                const latest=await be('guideNotes',{section:section.id});
                const current=latest.find(n=>n.id===target.id);
                if(!current || !panel.isConnected)return;
                notes=latest;
                compose(current,null,move);
                if(!move){editor.querySelector('textarea').value=draft;editor.prepend(mwNode('blockquote','현재 저장된 메모 · '+current.text));}
              }catch(error){info.textContent=error.message;}
            });
            info.append(reload);
          }else submit.disabled=false;
        }
      };
      (move?picker:field).focus();
    }
    function entry(n,isReply) {
      const article=mwNode('article',undefined,isReply?'mw-reply':'mw-note');
      article.append(mwNode('small',n.author+' · '+n.created.slice(0,16)),mwNode('p',n.text));
      if(n.editedBy)article.append(mwNode('small',n.editedBy+' 수정 · '+n.updated.slice(0,16)));
      const actions=mwNode('div',undefined,'mw-actions');
      if(!isReply)actions.append(mwButton('답글',()=>compose(null,n,false),'mw-text'));
      actions.append(mwButton('수정',()=>compose(n,null,false),'mw-text'));
      if(!isReply && unresolved)actions.append(mwButton('문단 다시 연결',()=>compose(n,null,true),'mw-text'));
      article.append(actions);detail.append(article);
    }
    if(block)detail.append(mwNode('blockquote',block.anchor.quote));
    for(const root of roots){
      if(unresolved)detail.append(mwNode('blockquote',root.anchor.quote));
      entry(root,false);
      notes.filter(n=>n.parent===root.id).forEach(n=>entry(n,true));
    }
    if(block && !roots.length)compose(null,null,false);
    else if(block)detail.append(mwButton('새 메모',()=>compose(null,null,false)));
    panel.onkeydown=e=>{if(e.key==='Escape'){e.stopPropagation();close();trigger.focus();}};
    const position=()=>{
      const r=trigger.getBoundingClientRect(), w=panel.offsetWidth, h=panel.offsetHeight;
      panel.style.left=Math.max(8,Math.min(innerWidth-w-8,r.right-w))+'px';
      panel.style.top=Math.max(8,Math.min(innerHeight-h-8,r.bottom+7))+'px';
    };
    position();
    const follow=new ResizeObserver(position);follow.observe(panel);
    const onMove=()=>{if(panel.isConnected)position();};
    window.addEventListener('scroll',onMove,true);window.addEventListener('resize',onMove);
    const gone=new MutationObserver(()=>{
      if(panel.isConnected)return;
      follow.disconnect();gone.disconnect();window.removeEventListener('scroll',onMove,true);window.removeEventListener('resize',onMove);
    });
    gone.observe(document.querySelector('#main'),{childList:true,subtree:true});
    if(roots.length)top.querySelector('button').focus();
  }
  function mode(active){
    ++generation; close(); mwNoteMode=active; tray.hidden=!active;toggle.setAttribute('aria-pressed',String(active));
    if(active)refresh();
    else { pins.replaceChildren(); doc.querySelectorAll('.mw-pin').forEach(n=>n.remove());head.querySelectorAll('.mw-pin').forEach(n=>n.remove());}
  }
  toggle.onclick=()=>mode(!mwNoteMode);
  if(mwNoteMode)mode(true);
}
