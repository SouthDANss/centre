/**
 * Google Apps Script: публічне читання каталогу програм із Google Sheets.
 *
 * Налаштування:
 * 1. Створіть Google Sheet та вкладку з назвою Programs.
 * 2. Додайте заголовки колонок, як у README.md.
 * 3. Розширення → Apps Script, вставте цей код.
 * 4. У Script Properties додайте SPREADSHEET_ID = ID вашої таблиці.
 * 5. Розгорнути → Нове розгортання → Вебзастосунок.
 *    Виконувати як: Я; Хто має доступ: Усі.
 * 6. Скопіюйте URL /exec у config.js на сайті.
 *
 * Цей endpoint повертає лише опубліковані поля каталогу.
 * Не зберігайте тут персональні дані заявників.
 */

function doGet(e) {
  try {
    var id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
    if (!id) throw new Error('Не задано SPREADSHEET_ID у Script Properties');

    var spreadsheet = SpreadsheetApp.openById(id);
    var sheet = spreadsheet.getSheetByName('Programs');
    if (!sheet) throw new Error('Не знайдено вкладку Programs');

    var values = sheet.getDataRange().getDisplayValues();
    if (values.length < 2) return outputResponse({ programs: [] }, e);

    var headers = values.shift().map(function (h) { return String(h).trim(); });
    var programs = values.map(function (row) {
      var item = {};
      headers.forEach(function (header, index) {
        if (header) item[header] = row[index] || '';
      });
      return item;
    }).filter(function (item) {
      return item.title && String(item.status || 'active').toLowerCase() !== 'hidden';
    });

    return outputResponse({ programs: programs }, e);
  } catch (error) {
    return outputResponse({ error: true, message: error.message, programs: [] }, e);
  }
}

// JSONP дає змогу браузеру отримати каталог без CORS-запиту до Apps Script.
function outputResponse(data, e) {
  var callback = e && e.parameter ? e.parameter.callback : '';
  if (callback && /^[a-zA-Z_$][0-9a-zA-Z_$]*$/.test(callback)) {
    return ContentService
      .createTextOutput(callback + '(' + JSON.stringify(data) + ');')
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService
    .createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}

/** Запустіть вручну один раз, якщо хочете створити заголовки автоматично. */
function createProgramsSheetHeaders() {
  var id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (!id) throw new Error('Спочатку задайте SPREADSHEET_ID у Script Properties');
  var ss = SpreadsheetApp.openById(id);
  var sheet = ss.getSheetByName('Programs') || ss.insertSheet('Programs');
  var headers = [
    'id','title','category','hours','format','audience','description',
    'shortDescription','results','featured','status','registrationUrl'
  ];
  sheet.clear();
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  sheet.setFrozenRows(1);
  sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
}
