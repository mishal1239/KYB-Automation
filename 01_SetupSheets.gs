/**
 * 01_SetupSheets.gs
 * Creates and formats all dashboard tabs (Submission Log, Processing Log, etc.).
 * Run setupDashboard() once (or again to refresh formatting).
 */

function setupDashboard() {
  var ss = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);

  var tabs = [
    {
      name: '📋 Submission Log',
      headers: ['Date', 'File Name', 'Doc Type', 'Language', 'Risk Level', 'Status', 'Drive Link'],
      widths: [100, 180, 80, 80, 90, 100, 250]
    },
    {
      name: '📋 Processing Log',
      headers: ['Date', 'File Name', 'Status', 'Error / Notes'],
      widths: [100, 180, 90, 400]
    },
    {
      name: '👤 Extracted Entities',
      headers: ['Date', 'File Name', 'Legal Business Name', 'Email', 'Address', 'Country', 'Tax ID/EIN', 'Ownership', 'CP Count', 'UBO Count'],
      widths: [100, 150, 150, 150, 200, 80, 120, 120, 80, 80]
    },
    {
      name: '📧 Emails & Websites',
      headers: ['Date', 'File Name', 'Emails', 'URLs', 'Phone Numbers'],
      widths: [100, 150, 200, 200, 150]
    },
    {
      name: '🚩 Risk Flags',
      headers: ['Date', 'File Name', 'Category', 'Severity', 'Description', 'Field Reference'],
      widths: [100, 150, 120, 90, 250, 120]
    },
    {
      name: '🌐 Translations',
      headers: ['Date', 'File Name', 'Detected Language', 'English Translation', 'AI Summary', 'Confidence %'],
      widths: [100, 150, 100, 300, 200, 90]
    },
    {
      name: '📋 KYB Compliance',
      headers: ['Date', 'File Name', 'Doc Type', 'Requirements Met', 'Requirements Missing', 'PO Box?', 'Date Valid?', 'AI Double-Check Notes'],
      widths: [100, 150, 120, 250, 250, 70, 80, 300]
    },
    {
      name: '✅ Review Workflow',
      headers: ['Date', 'File Name', 'Status', 'Reviewer', 'Reviewed At', 'Notes'],
      widths: [100, 180, 120, 120, 120, 250]
    }
  ];

  for (var i = 0; i < tabs.length; i++) {
    var tab = tabs[i];
    var sheet = ss.getSheetByName(tab.name);
    if (!sheet) {
      sheet = ss.insertSheet(tab.name, i);
    }

    var headerRow = sheet.getRange(1, 1, 1, tab.headers.length);
    headerRow.setValues([tab.headers]);
    headerRow.setFontWeight('bold').setBackground('#1a73e8').setFontColor('#ffffff');
    sheet.setFrozenRows(1);

    for (var j = 0; j < tab.widths.length; j++) {
      sheet.setColumnWidth(j + 1, tab.widths[j]);
    }

    if (tab.name === '✅ Review Workflow') {
      var statusCol = 3;
      var rule = SpreadsheetApp.newDataValidation()
        .requireValueInList(['Pending', 'Under Review', 'Approved', 'Rejected', 'Needs More Info'], true)
        .setAllowInvalid(false)
        .build();
      sheet.getRange(2, statusCol, 1000, statusCol).setDataValidation(rule);
    }
  }

  SpreadsheetApp.getUi().alert('Dashboard setup complete. All tabs created and formatted.');
}
