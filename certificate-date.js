// The editor and the PDF renderer must agree, including on older templates.
(() => {
  'use strict';
  const formats=['numeric','long','short','quoted'];
  const months=['січня','лютого','березня','квітня','травня','червня',
    'липня','серпня','вересня','жовтня','листопада','грудня'];
  function format(iso,style='numeric'){
    // The source is a calendar day in Kyiv. Avoid timezone conversions.
    const [year,month,day]=iso.split('-');
    if(style==='numeric')return [day,month,year].join('.');
    const label=style==='quoted'?'«'+Number(day)+'»':Number(day);
    return [label,months[Number(month)-1],year,style==='short'?'р.':'року'].join(' ');
  }
  const api={formats,format};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  else window.DPUCertificateDate=api;
})();
