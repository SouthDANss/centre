// Скрипт для окремого приватного проєкту Apps Script. Власник запускає setupDpu.
// Параметри чинного проєкту зберігаються у його властивостях.
const DPU_BOOT = null;
const PROGRAMS = ['id','title','category','hours','format','audience','description','shortDescription','results','featured','status'];
const COLUMNS = ['ApplicationID','CreatedAt','Email','FullName','Institution','Position','Phone','ProgramTitle','FirebaseUID','EnrollmentStatus','PaymentStatus','Amount','InvoiceNumber','InvoiceUrl','ResponseID','AccountState'];
const PROGRAM_FIELD = 'Навчальна програма';
const NO_COURSES = 'Набір поки закрито';
const props_ = () => PropertiesService.getScriptProperties();

function setupDpu() {
  return locked_(function () {
    const p = props_();
    if (DPU_BOOT) {
      if (p.getProperty('PROJECT_ID') && p.getProperty('PROJECT_ID') !== DPU_BOOT.projectId) throw Error('Інший проєкт Firebase');
      p.setProperties({PROJECT_ID:DPU_BOOT.projectId, APP_ID:DPU_BOOT.appId,
        FIREBASE_WEB_API_KEY:DPU_BOOT.apiKey, SECRET_HASH:DPU_BOOT.hash});
    }
    if (!p.getProperty('SECRET_HASH') && p.getProperty('APPS_SCRIPT_SHARED_SECRET')) {
      p.setProperty('SECRET_HASH', digest_(p.getProperty('APPS_SCRIPT_SHARED_SECRET')));
      p.deleteProperty('APPS_SCRIPT_SHARED_SECRET');
    }
    ['PROJECT_ID','APP_ID','FIREBASE_WEB_API_KEY','SECRET_HASH'].forEach(k => {
      if (!p.getProperty(k)) throw Error('Бракує властивості ' + k);
    });
    let ss;
    if (p.getProperty('SPREADSHEET_ID')) ss = book_();
    else {
      ss = SpreadsheetApp.create('ДПУ — програми та заявки');
      p.setProperty('SPREADSHEET_ID', ss.getId());
      ss.getSheets()[0].setName('Programs');
      ss.setSpreadsheetTimeZone('Europe/Kyiv');
    }
    const courses = sheet_(ss, 'Programs', PROGRAMS);
    sheet_(ss,'Enrollments',COLUMNS);
    if (courses.getLastRow() === 1 && !p.getProperty('SEEDED')) {
      courses.appendRow(['test-01','Тестова програма ДПУ','Тестування','1 година','Дистанційна','','Перевірка реєстрації','','','FALSE','hidden']);
      p.setProperty('SEEDED','1');
    }
    let form;
    if (p.getProperty('FORM_ID')) form = form_();
    else {
      form = FormApp.create('ДПУ | Реєстрація на навчання', false);
      p.setProperty('FORM_ID',form.getId());
      form.setDestination(FormApp.DestinationType.SPREADSHEET,ss.getId());
    }
    if (!p.getProperty('FORM_READY')) {
      form.setDescription('Вкажіть адресу, до якої маєте доступ. Пароль до кабінету ви встановите через лист Firebase. Не вводьте тут паролі або банківські дані.')
        .setConfirmationMessage('Дякуємо за заявку! Для першого входу перевірте електронну пошту, зокрема папку «Спам». Якщо вже маєте кабінет, увійдіть зі своїм паролем.')
        .setCollectEmail(false).setAllowResponseEdits(false).setPublishingSummary(false);
      const existing = form.getItems().map(i=>i.getTitle());
      ['ПІБ','Електронна пошта','Телефон','Установа','Посада'].forEach((title,index)=>{
        if (!existing.includes(title)) {
          const q=form.addTextItem().setTitle(title).setRequired(index<2);
          if (index===1) q.setValidation(FormApp.createTextValidation().requireTextIsEmail().build());
        }
      });
      if (!existing.includes(PROGRAM_FIELD)) form.addListItem().setTitle(PROGRAM_FIELD).setRequired(true).setChoiceValues([NO_COURSES]);
      p.setProperty('FORM_READY','1');
    }
    if (form.getDestinationType() && form.getDestinationId() !== ss.getId()) throw Error('Форму вже зв’язано з іншою таблицею');
    if (!form.getDestinationType()) form.setDestination(FormApp.DestinationType.SPREADSHEET,ss.getId());
    sync_(ss,form);
    if (!hasTrigger_('onRegistrationFormSubmit',form.getId())) ScriptApp.newTrigger('onRegistrationFormSubmit').forForm(form).onFormSubmit().create();
    if (!hasTrigger_('onProgramEdit',ss.getId())) ScriptApp.newTrigger('onProgramEdit').forSpreadsheet(ss).onEdit().create();
    SpreadsheetApp.flush();
    console.log('Таблиця — ' + ss.getUrl());
    console.log('Редактор форми — ' + form.getEditUrl());
    console.log('Перевірте текст і доступ респондентів. Для прийому заявок активуйте програми й опублікуйте форму.');
  });
}
function hasTrigger_(name,id) {
  return ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === name && t.getTriggerSourceId() === id);
}
function book_(){ return SpreadsheetApp.openById(props_().getProperty('SPREADSHEET_ID')); }
function form_(){ return FormApp.openById(props_().getProperty('FORM_ID')); }
function locked_(fn){
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try { return fn(); } finally { lock.releaseLock(); }
}
function sheet_(ss,name,headers) {
  const sheet=ss.getSheetByName(name)||ss.insertSheet(name);
  if (!sheet.getLastRow()) {
    sheet.getRange(1,1,1,headers.length).setValues([headers]).setFontWeight('bold').setFontColor('#ffffff').setBackground('#102b55');
    sheet.setFrozenRows(1);
    sheet.setColumnWidths(1,headers.length,155);
    sheet.setColumnWidth(name==='Programs'?2:name==='Site'?1:8,330);
  }
  check_(sheet,headers);
  return sheet;
}
function check_(sheet,headers) {
  if (!sheet || sheet.getRange(1,1,1,headers.length).getDisplayValues()[0].join('|')!==headers.join('|')) throw Error('Перевірте заголовки та порядок колонок');
}
function rows_(sheet,headers) {
  check_(sheet,headers);
  const count=sheet.getLastRow()-1;
  if (!count) return [];
  return sheet.getRange(2,1,count,headers.length).getDisplayValues().map(row => {
    const item={};
    headers.forEach((h,i)=>item[h]=String(row[i]||'').trim());
    return item;
  });
}
function programs_(ss,submittedAt) {
  const used=new Set(), names=new Set(), sheet=ss.getSheetByName('Programs');
  const rows=rows_(sheet,PROGRAMS);
  // Read deadlines separately so private intake settings never enter the catalog.
  const dates=sheet.getRange(1,15,rows.length+1,1).getDisplayValues();
  const kyiv=d=>Utilities.formatDate(d,'Europe/Kiev','yyyy-MM-dd');
  const today=kyiv(new Date()), day=submittedAt?kyiv(submittedAt):today;
  return rows.filter((r,i)=>{
    const status=r.status.toLowerCase(), raw=dates[i+1][0];
    if (!raw) return status==='active';
    if (dates[0][0]!=='DPU_Intake') return false;
    let intake;
    try { intake=JSON.parse(raw); } catch (_) { return false; }
    const close=intake && intake.close;
    if (!intake || !intake.id || typeof close!=='string' || !/^20\d\d-\d\d-\d\d$/.test(close) ||
        !Number.isFinite(Date.parse(close)) || new Date(close).toISOString().slice(0,10)!==close || day>close) return false;
    // A midnight timer may finish before a timely submission's trigger runs.
    return status==='active' || (status==='closed' && !!submittedAt && today>close);
  }).map(r=>{
    if (!r.id || !r.title || used.has(r.id) || names.has(r.title) || r.title===NO_COURSES) throw Error('Унікальні id та назва обов’язкові');
    used.add(r.id); names.add(r.title); return r;
  });
}
function syncPrograms(){ locked_(()=>sync_(book_(),form_())); }
function onProgramEdit(e) {
  if (e && e.source.getId()===props_().getProperty('SPREADSHEET_ID') && e.range.getSheet().getName()==='Programs') syncPrograms();
}
function sync_(ss,form) {
  const list=form.getItems(FormApp.ItemType.LIST).find(i=>i.getTitle()===PROGRAM_FIELD);
  if (!list) throw Error('У формі немає списку «Навчальна програма»');
  const item=list.asListItem(), active=programs_(ss), names=active.map(r=>r.title);
  item.setChoiceValues(names.length ? names : [NO_COURSES]);
  if (form.isPublished()) form.setAcceptingResponses(Boolean(names.length));
  try {
    const sample=form.createResponse().withItemResponse(item.createResponse(names[0]||NO_COURSES)).toPrefilledUrl();
    const found=sample.match(/[?&](entry\.\d+)=/);
    props_().setProperty('ENTRY',found?found[1]:'');
  } catch (_) { props_().setProperty('ENTRY',''); }
  const site=sheet_(ss,'Site',['googleFormUrl','entry']);
  const enabled=names.length && form.isPublished() && form.isAcceptingResponses();
  site.getRange(2,1,1,3).setValues([[enabled?form.getPublishedUrl():'',props_().getProperty('ENTRY')||'',JSON.stringify(active.map(r=>[r.id,r.title]))]]);
  SpreadsheetApp.flush();
}
function digest_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8)
    .map(b=>('0'+(b&255).toString(16)).slice(-2)).join('');
}
function allowed_(secret) {
  if (typeof secret!=='string' || secret.length<32 || secret.length>256) return false;
  const actual=digest_(secret), expected=props_().getProperty('SECRET_HASH')||'';
  if(expected.length!==64) return false;
  let diff=0;
  for(let i=0;i<64;i++) diff |= actual.charCodeAt(i)^expected.charCodeAt(i);
  return diff===0;
}
function json_(value) { return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON); }
function doGet() { return json_({service:'dpu-centre',version:3}); }
function doPost(e) {
  try {
    const body=JSON.parse(e.postData.contents);
    if (!allowed_(body.secret)) return json_({error:'denied'});
    const p=props_(), ss=book_();
    if (body.action==='health') {
      const form=form_();
      return json_({projectId:p.getProperty('PROJECT_ID'),form:form.getEditUrl(),sheet:ss.getUrl(),
        linked:form.getDestinationId()===ss.getId(),trigger:hasTrigger_('onRegistrationFormSubmit',form.getId()),
        sync:hasTrigger_('onProgramEdit',ss.getId())});
    }
    if (body.action==='catalog') {
      const form=form_();
      return json_({programs:programs_(ss), entry:p.getProperty('ENTRY'),
        googleFormUrl:form.isPublished() && form.isAcceptingResponses()?form.getPublishedUrl():'',
        appId:p.getProperty('APP_ID'),projectId:p.getProperty('PROJECT_ID')});
    }
    if (body.action==='myEnrollments' && body.email && body.uid) {
      const email=String(body.email).trim().toLowerCase();
      const rows=rows_(ss.getSheetByName('Enrollments'),COLUMNS);
      return json_({enrollments:rows.filter(r=>r.Email.toLowerCase()===email && (!r.FirebaseUID || r.FirebaseUID===body.uid))
        .map(r=>({applicationId:r.ApplicationID,programTitle:r.ProgramTitle,createdAt:r.CreatedAt,
          enrollmentStatus:r.EnrollmentStatus,paymentStatus:r.PaymentStatus,invoiceNumber:r.InvoiceNumber,invoiceUrl:r.InvoiceUrl,amount:r.Amount}))});
    }
    return json_({error:'unknown'});
  } catch (_) { return json_({error:'request_failed'}); }
}
function cell_(x) { const s=String(x||'').trim(); return /^[=+@\-]/.test(s) ? "'"+s : s; }
function onRegistrationFormSubmit(e) {
  if (!e || !e.response || e.source.getId()!==props_().getProperty('FORM_ID')) throw Error('Ця функція запускається тригером Google Forms');
  const response=e.response, id=response.getId(), a={};
  response.getItemResponses().forEach(i=>{a[i.getItem().getTitle()]=String(i.getResponse()).trim();});
  const email=(a['Електронна пошта']||'').toLowerCase();
  if (!id || !a['ПІБ'] || !/^[^\s@=+'-][^\s@]*@[^\s@]+\.[^\s@]+$/.test(email)) throw Error('Перевірте дані форми');
  return locked_(()=>{
    const ss=book_(), sheet=ss.getSheetByName('Enrollments');
    const rows=rows_(sheet,COLUMNS);
    if (rows.some(r=>r.ResponseID===id)) return;
    const submittedAt=response.getTimestamp();
    if (!submittedAt || !Number.isFinite(submittedAt.getTime())) throw Error('Немає часу подання відповіді.');
    const program=programs_(ss,submittedAt).find(r=>r.title===a[PROGRAM_FIELD]);
    if (!program) {
      console.warn('Набір закрито. Відповідь залишено у Google Формі без реєстрації.');
      return;
    }
    const appId='DPU-'+Utilities.getUuid().slice(0,12).toUpperCase();
    const prior=rows.find(r=>r.Email.toLowerCase()===email && r.FirebaseUID);
    const price=String(ss.getSheetByName('Programs').getRange(2,1,ss.getSheetByName('Programs').getLastRow()-1,12).getDisplayValues().find(v=>String(v[0]).trim()===program.id)?.[11]||'').trim().replace(',','.');
    const known=/^\d{1,8}(?:\.\d{1,2})?$/.test(price);
    sheet.appendRow([appId,submittedAt,email,cell_(a['ПІБ']),cell_(a['Установа']),cell_(a['Посада']),
      cell_(a['Телефон']),cell_(program.title),prior?prior.FirebaseUID:'','На розгляді',known&&Number(price)===0?'Безоплатно':'Очікує рахунку',known?price+' грн':'','','',id,'Створення',cell_(program.id),'']);
    SpreadsheetApp.flush();
    const line=sheet.getLastRow();
    const status=sheet.getRange(line,16);
    try {
      if (prior) { status.setValue('Кабінет існує'); return; }
      const user=firebase_('signUp',{email,password:Utilities.getUuid()+Utilities.getUuid()+'aA1!',returnSecureToken:true});
      if (user.error && user.error.message==='EMAIL_EXISTS') { status.setValue('Кабінет існує'); return; }
      if (!user.localId) throw Error('account');
      sheet.getRange(line,9).setValue(user.localId);
      const mail=firebase_('sendOobCode',{requestType:'PASSWORD_RESET',email});
      if(mail.error) throw Error('mail');
      status.setValue('Запит на лист прийнято');
    } catch (_) {
      status.setValue('Перевірити Firebase');
      throw Error('Заявку збережено. Перевірте Firebase Authentication та квоту листів.');
    } finally { SpreadsheetApp.flush(); }
  });
}
function firebase_(action,payload) {
  const key=props_().getProperty('FIREBASE_WEB_API_KEY');
  const resp=UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:'+action+'?key='+encodeURIComponent(key),
    {method:'post',contentType:'application/json',payload:JSON.stringify(payload),muteHttpExceptions:true,headers:{'X-Firebase-Locale':'uk'}});
  const value=JSON.parse(resp.getContentText());
  if(resp.getResponseCode()!==200 && !value.error) throw Error('firebase');
  return value;
}

/** Запустити один раз у чинному приватному проєкті. Повторний запуск безпечний. */
function installAdmin() {
  locked_(()=>{
    const ss=book_();
    const extend=(name,base,keys)=>{
      const tab=ss.getSheetByName(name);
      check_(tab,base);
      const area=tab.getRange(1,base.length+1,Math.max(tab.getLastRow(),1),keys.length);
      const row=area.getDisplayValues()[0];
      if(row.join('|')===keys.join('|')) return;
      if(!area.isBlank()) throw Error('Перевірте додаткові стовпці '+name);
      tab.getRange(1,base.length+1,1,keys.length).setValues([keys]).setBackground('#102b55').setFontColor('#ffffff').setFontWeight('bold');
    };
    extend('Programs',PROGRAMS,['price','materials']);
    extend('Enrollments',COLUMNS,['ProgramID','InvoiceDetails']);
    extend('Site',['googleFormUrl','entry'],['SyncedPrograms']);
    sheet_(ss,'Brand',['Primary','Accent','Logo','InvoiceTemplate']);
    sheet_(ss,'Posts',['ID','Title','Body','Link','State','Created','Updated']);
    sheet_(ss,'Access',['Email','State','ChangedBy','ChangedAt']);
    const programRows=rows_(ss.getSheetByName('Programs'),PROGRAMS);
    const enroll=ss.getSheetByName('Enrollments');
    const existing=rows_(enroll,COLUMNS.concat(['ProgramID','InvoiceDetails']));
    existing.forEach((r,i)=>{
      if (!r.ApplicationID || r.ProgramID) return;
      const matching=programRows.filter(c=>c.title===r.ProgramTitle && c.id);
      if(matching.length===1) enroll.getRange(i+2,17).setValue(cell_(matching[0].id));
    });
    SpreadsheetApp.flush();
    sync_(ss,form_());
    if(!ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()==='syncAdminChanges')){
      ScriptApp.newTrigger('syncAdminChanges').timeBased().everyMinutes(1).create();
    }
    console.log('Admin sheets ready. Sync timer installed.');
  });
}
// Зміни через Sheets API не створюють подію onEdit.
function syncAdminChanges(){
  locked_(()=>{
    const ss=book_(), site=ss.getSheetByName('Site');
    const signature=JSON.stringify(programs_(ss).map(r=>[r.id,r.title]));
    if(site.getRange(2,3).getDisplayValue()!==signature) sync_(ss,form_());
  });
}
