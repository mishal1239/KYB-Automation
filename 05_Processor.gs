/**
 * 05_Processor.gs
 * Main orchestrator: scans Drive folder, runs pipeline, writes results, sends alerts.
 */

const PROCESSED_KEY = 'kyc_processed_file_ids';

/**
 * Process new documents from the intake folder. Called by trigger or menu.
 */
function processNewDocuments() {
  if (!CONFIG.DRIVE_FOLDER_ID) {
    console.error('DRIVE_FOLDER_ID not set in Config');
    return;
  }

  const folder = DriveApp.getFolderById(CONFIG.DRIVE_FOLDER_ID);
  const files = folder.getFiles();
  const processed = getProcessedFileIds();
  const maxBytes = CONFIG.MAX_FILE_SIZE_MB * 1024 * 1024;
  let count = 0;

  while (files.hasNext()) {
    const file = files.next();
    const id = file.getId();
    if (processed.indexOf(id) !== -1) continue;

    const size = file.getSize();
    if (size > maxBytes) {
      console.warn('Skipped (too large): ' + file.getName());
      continue;
    }

    const mime = file.getMimeType();
    if (!isSupportedType(mime)) continue;

    try {
      var result = processSingleFile(file);
      if (result && result.success) {
        processed.push(id);
        count++;
      }
      // If result.deferred (quota), don't add to processed – next run will retry
    } catch (e) {
      var errMsg = e.toString ? e.toString() : String(e);
      console.error('Error processing ' + file.getName() + ':', errMsg);
      appendProcessingLog(Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm'), file.getName(), 'Failed', errMsg);
    }
  }

  if (count > 0) {
    saveProcessedFileIds(processed);
  }
}

/**
 * Process only the test folder (Luis Otavio). Exclusively scoped - does not touch other intake files.
 * Use from menu: KYC/KYB Tools > Process Test Folder (Luis Otavio)
 */
function processTestFolder() {
  var testFolder = null;

  if (CONFIG.TEST_FOLDER_ID) {
    try {
      testFolder = DriveApp.getFolderById(CONFIG.TEST_FOLDER_ID);
    } catch (e) {
      SpreadsheetApp.getUi().alert('TEST_FOLDER_ID invalid. Check Config.');
      return;
    }
  } else if (CONFIG.DRIVE_FOLDER_ID) {
    var intakeFolder = DriveApp.getFolderById(CONFIG.DRIVE_FOLDER_ID);
    var subfolders = intakeFolder.getFolders();
    while (subfolders.hasNext()) {
      var folder = subfolders.next();
      if (folder.getName() === CONFIG.TEST_FOLDER_NAME) {
        testFolder = folder;
        break;
      }
    }
    if (!testFolder) {
      SpreadsheetApp.getUi().alert('Test folder "' + CONFIG.TEST_FOLDER_NAME + '" not found. Set TEST_FOLDER_ID in Config for direct path (e.g. 1etbLcCmRnrFD2s1C-OTgu6FOgBN8BdJP).');
      return;
    }
  } else {
    SpreadsheetApp.getUi().alert('Set DRIVE_FOLDER_ID or TEST_FOLDER_ID in Config.');
    return;
  }

  var allFiles = collectSupportedFilesRecursively(testFolder);
  var processed = getProcessedFileIds();
  var maxBytes = CONFIG.MAX_FILE_SIZE_MB * 1024 * 1024;
  var successCount = 0;
  var failCount = 0;
  var deferredCount = 0;
  var failNames = [];
  var maxToProcess = CONFIG.MAX_FILES_PER_RUN || 999;
  var attempted = 0;

  for (var i = 0; i < allFiles.length; i++) {
    if (attempted >= maxToProcess) break;
    var file = allFiles[i];
    var id = file.getId();
    if (processed.indexOf(id) !== -1) continue;

    var size = file.getSize();
    if (size > maxBytes) {
      console.warn('Skipped (too large): ' + file.getName());
      continue;
    }

    var mime = file.getMimeType();
    if (!isSupportedType(mime)) continue;

    attempted++;
    try {
      var result = processSingleFile(file);
      if (result && result.success) {
        processed.push(id);
        successCount++;
      } else if (result && result.deferred) {
        deferredCount++;
      } else {
        failCount++;
        failNames.push(file.getName());
      }
      if (CONFIG.DELAY_BETWEEN_FILES_MS > 0 && i < allFiles.length - 1) {
        Utilities.sleep(CONFIG.DELAY_BETWEEN_FILES_MS);
      }
    } catch (e) {
      var errMsg = e.toString ? e.toString() : String(e);
      console.error('Error processing ' + file.getName() + ':', errMsg);
      appendProcessingLog(Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm'), file.getName(), 'Failed', errMsg);
      failCount++;
      failNames.push(file.getName());
    }
  }

  saveProcessedFileIds(processed);
  var remaining = 0;
  for (var k = 0; k < allFiles.length; k++) {
    if (processed.indexOf(allFiles[k].getId()) === -1) remaining++;
  }
  var msg = 'Test run complete.\n\n✓ Success: ' + successCount + '\n⏳ Deferred (quota): ' + deferredCount + '\n✗ Failed: ' + failCount;
  if (failCount > 0 && failNames.length <= 10) {
    msg += '\n\nFailed files:\n' + failNames.join('\n');
  } else if (failCount > 0) {
    msg += '\n\nFirst 10 failed: ' + failNames.slice(0, 10).join(', ');
  }
  if (remaining > 0) {
    msg += '\n\n' + remaining + ' file(s) remaining. Auto-trigger will retry next run.';
  }
  msg += '\n\nSee 📋 Processing Log tab for details.';
  try {
    SpreadsheetApp.getUi().alert(msg);
  } catch (e) {
    console.log(msg);
  }
}

/**
 * Collect all supported files (PDF, DOCX, JPG, PNG) from folder and all subfolders.
 */
function collectSupportedFilesRecursively(folder) {
  var result = [];
  var files = folder.getFiles();
  while (files.hasNext()) {
    var file = files.next();
    if (isSupportedType(file.getMimeType())) result.push(file);
  }
  var subfolders = folder.getFolders();
  while (subfolders.hasNext()) {
    var sub = subfolders.next();
    result = result.concat(collectSupportedFilesRecursively(sub));
  }
  return result;
}

/**
 * Process a single file by ID (for manual re-run).
 * @param {string} fileId - Google Drive file ID
 */
function processSingleById(fileId) {
  const file = DriveApp.getFileById(fileId);
  processSingleFile(file);
}

/**
 * @returns {{ success: boolean, error: string }} success true if fully processed, error message if failed
 */
function processSingleFile(file) {
  var fileId = file.getId();
  var fileName = file.getName();
  var driveLink = 'https://drive.google.com/file/d/' + fileId + '/view';
  var now = new Date();
  var dateStr = Utilities.formatDate(now, Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm');

  console.log('Processing: ' + fileName);

  var rawText;
  try {
    rawText = extractTextFromFile(fileId);
  } catch (e) {
    var extractErr = e.toString ? e.toString() : String(e);
    appendSubmissionLog(dateStr, fileName, 'Unknown', '-', 'high', 'Failed: extraction error', driveLink);
    appendProcessingLog(dateStr, fileName, 'Failed', extractErr);
    return { success: false, error: extractErr };
  }

  if (!rawText || rawText.trim().length === 0) {
    appendSubmissionLog(dateStr, fileName, 'Unknown', '-', 'low', 'Failed: No text extracted', driveLink);
    appendProcessingLog(dateStr, fileName, 'Failed', 'No text extracted from document');
    return { success: false, error: 'No text extracted' };
  }

  var rawResult = analyzeDocumentWithGemini(rawText);
  var analysis = null;
  var geminiError = null;
  if (rawResult && rawResult.error) {
    geminiError = rawResult.error;
  } else if (rawResult) {
    analysis = rawResult;
  }

  if (geminiError) {
    var isQuota = /quota|rate limit|429|retry on next run/i.test(geminiError);
    appendProcessingLog(dateStr, fileName, isQuota ? 'Deferred' : 'Failed', isQuota ? 'Quota – will retry next run' : geminiError);
    if (!isQuota) appendSubmissionLog(dateStr, fileName, 'Unknown', '-', 'high', 'Failed: AI error', driveLink);
    return { success: false, error: geminiError, deferred: isQuota };
  }

  var contacts = extractContactsFromText(rawText);
  var docType = analysis ? analysis.doc_type || 'Unknown' : 'Unknown';
  var language = analysis ? analysis.language || '-' : '-';
  var riskLevel = analysis ? analysis.overall_risk || 'low' : 'low';
  var status = 'Processed';

  appendSubmissionLog(dateStr, fileName, docType, language, riskLevel, status, driveLink);

  if (analysis && analysis.entities) {
    var e = analysis.entities;
    appendExtractedEntities(dateStr, fileName,
      e.legal_business_name || e.full_name_or_company || '',
      e.email || '',
      e.address || '',
      e.country || '',
      e.tax_id_ein || e.id_numbers || '',
      e.ownership_structure || '',
      e.control_persons_count || '',
      e.ubo_count || '');
  }

  if (analysis && analysis.kyb_compliance_check) {
    var kcb = analysis.kyb_compliance_check;
    var met = Array.isArray(kcb.requirements_met) ? kcb.requirements_met.join('; ') : '';
    var missing = Array.isArray(kcb.requirements_missing) ? kcb.requirements_missing.join('; ') : '';
    var poBox = kcb.po_box_detected === true ? 'Yes' : 'No';
    var dateValid = kcb.document_date_valid === false ? 'No' : 'Yes';
    appendKybCompliance(dateStr, fileName, docType, met, missing, poBox, dateValid, kcb.ai_double_check_notes || '');
  }

  appendEmailsWebsites(dateStr, fileName,
    contacts.emails.join(', '),
    contacts.urls.join(', '),
    contacts.phones.join(', '));

  if (analysis && analysis.risk_flags && analysis.risk_flags.length > 0) {
    analysis.risk_flags.forEach(function (flag) {
      appendRiskFlags(dateStr, fileName, flag.category, flag.severity, flag.description, flag.field_reference || '');
    });
  }

  if (analysis) {
    appendTranslations(dateStr, fileName,
      analysis.language || '-',
      (analysis.translation || '').substring(0, 50000),
      analysis.summary || '',
      analysis.confidence != null ? String(Math.round(analysis.confidence * 100)) + '%' : '-');
  }

  appendReviewWorkflow(dateStr, fileName, 'Pending', '', '', '');

  if (CONFIG.NOTIFY_EMAIL && CONFIG.NOTIFY_ON_RISK.indexOf(riskLevel) !== -1) {
    sendRiskAlert(fileName, riskLevel, driveLink);
  }
  appendProcessingLog(dateStr, fileName, 'Success', '');
  return { success: true, error: '' };
}

function isSupportedType(mime) {
  return mime === MimeType.PDF ||
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    mime === MimeType.JPEG ||
    mime === MimeType.PNG ||
    mime === MimeType.GIF;
}

function getProcessedFileIds() {
  const raw = PropertiesService.getScriptProperties().getProperty(PROCESSED_KEY);
  return raw ? JSON.parse(raw) : [];
}

function saveProcessedFileIds(ids) {
  PropertiesService.getScriptProperties().setProperty(PROCESSED_KEY, JSON.stringify(ids));
}

function appendSubmissionLog(dateStr, fileName, docType, language, riskLevel, status, driveLink) {
  const ss = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
  const sheet = ss.getSheetByName('📋 Submission Log');
  if (!sheet) return;
  sheet.appendRow([dateStr, fileName, docType, language, riskLevel, status, driveLink]);
}

function appendExtractedEntities(dateStr, fileName, legalName, email, address, country, taxId, ownership, cpCount, uboCount) {
  var ss = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
  var sheet = ss.getSheetByName('👤 Extracted Entities');
  if (!sheet) return;
  sheet.appendRow([dateStr, fileName, legalName || '', email || '', address || '', country || '', taxId || '', ownership || '', cpCount || '', uboCount || '']);
}

function appendKybCompliance(dateStr, fileName, docType, requirementsMet, requirementsMissing, poBox, dateValid, aiNotes) {
  var ss = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
  var sheet = ss.getSheetByName('📋 KYB Compliance');
  if (!sheet) return;
  sheet.appendRow([dateStr, fileName, docType || '', requirementsMet || '', requirementsMissing || '', poBox || 'No', dateValid || 'Yes', aiNotes || '']);
}

function appendProcessingLog(dateStr, fileName, status, errorNotes) {
  var ss = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
  var sheet = ss.getSheetByName('📋 Processing Log');
  if (!sheet) return;
  sheet.appendRow([dateStr, fileName, status || '', errorNotes || '']);
}

function appendEmailsWebsites(dateStr, fileName, emails, urls, phones) {
  const ss = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
  const sheet = ss.getSheetByName('📧 Emails & Websites');
  if (!sheet) return;
  sheet.appendRow([dateStr, fileName, emails, urls, phones]);
}

function appendRiskFlags(dateStr, fileName, category, severity, description, fieldRef) {
  const ss = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
  const sheet = ss.getSheetByName('🚩 Risk Flags');
  if (!sheet) return;
  sheet.appendRow([dateStr, fileName, category, severity, description, fieldRef]);
}

function appendTranslations(dateStr, fileName, language, translation, summary, confidence) {
  const ss = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
  const sheet = ss.getSheetByName('🌐 Translations');
  if (!sheet) return;
  sheet.appendRow([dateStr, fileName, language, translation, summary, confidence]);
}

function appendReviewWorkflow(dateStr, fileName, status, reviewer, reviewedAt, notes) {
  const ss = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
  const sheet = ss.getSheetByName('✅ Review Workflow');
  if (!sheet) return;
  sheet.appendRow([dateStr, fileName, status, reviewer, reviewedAt, notes]);
}

function sendRiskAlert(fileName, riskLevel, driveLink) {
  const subject = '[KYC] ' + riskLevel.toUpperCase() + ' risk: ' + fileName;
  const body = 'A document was flagged with ' + riskLevel + ' risk.\n\nFile: ' + fileName + '\nLink: ' + driveLink;
  GmailApp.sendEmail(CONFIG.NOTIFY_EMAIL, subject, body);
}

function resetProcessedList() {
  PropertiesService.getScriptProperties().deleteProperty(PROCESSED_KEY);
  SpreadsheetApp.getUi().alert('Processed list cleared. Failed files will be retried on next run.');
}

var DASHBOARD_SHEET_NAMES = [
  '📋 Submission Log',
  '📋 Processing Log',
  '👤 Extracted Entities',
  '📧 Emails & Websites',
  '🚩 Risk Flags',
  '🌐 Translations',
  '📋 KYB Compliance',
  '✅ Review Workflow'
];

/**
 * Clear all data from dashboard tabs (keeps headers). Resets processed list. Then runs test folder.
 */
function clearAllAndRetryTest() {
  var ui = SpreadsheetApp.getUi();
  var confirm = ui.alert(
    'Clear All & Retry Test',
    'This will:\n\n1. Clear all data from dashboard tabs (Submission Log, Processing Log, etc.)\n2. Reset the processed list so all files are retried\n3. Run Process Test Folder (Luis Otavio)\n\nContinue?',
    ui.ButtonSet.YES_NO
  );
  if (confirm !== ui.Button.YES) return;

  var ss = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
  for (var i = 0; i < DASHBOARD_SHEET_NAMES.length; i++) {
    var sheet = ss.getSheetByName(DASHBOARD_SHEET_NAMES[i]);
    if (sheet && sheet.getLastRow() > 1) {
      sheet.getRange(2, 1, sheet.getLastRow(), sheet.getLastColumn()).clearContent();
    }
  }

  PropertiesService.getScriptProperties().deleteProperty(PROCESSED_KEY);
  ui.alert('Dashboard cleared. Starting test run...');
  processTestFolder();
}

function installTrigger() {
  var fn = CONFIG.TRIGGER_RUNS_TEST_FOLDER ? 'processTestFolder' : 'processNewDocuments';
  ScriptApp.newTrigger(fn)
    .timeBased()
    .everyMinutes(5)
    .create();
  SpreadsheetApp.getUi().alert('Auto-trigger installed. ' + fn + ' runs every 5 minutes.');
}

function removeTrigger() {
  const triggers = ScriptApp.getProjectTriggers();
  triggers.forEach(function (t) {
    if (t.getHandlerFunction() === 'processNewDocuments') {
      ScriptApp.deleteTrigger(t);
    }
  });
  SpreadsheetApp.getUi().alert('Auto-trigger removed.');
}

/**
 * Remove ALL project triggers. Use to stop all scheduled executions.
 */
function removeAllTriggers() {
  const triggers = ScriptApp.getProjectTriggers();
  triggers.forEach(function (t) {
    ScriptApp.deleteTrigger(t);
  });
  SpreadsheetApp.getUi().alert('All triggers removed (' + triggers.length + '). No scheduled executions will run.');
}

function refreshDashboardStats() {
  const ss = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
  const sheet = ss.getSheetByName('✅ Review Workflow');
  if (!sheet) return;
  const data = sheet.getDataRange().getValues();
  let pending = 0, approved = 0, rejected = 0;
  const statusCol = 2;
  for (let i = 1; i < data.length; i++) {
    const val = data[i][statusCol];
    if (!val || String(val).indexOf('Stats') === 0) continue;
    const s = String(val).toLowerCase();
    if (s === 'pending' || s === 'under review' || s === 'needs more info') pending++;
    else if (s === 'approved') approved++;
    else if (s === 'rejected') rejected++;
  }
  const lastRow = sheet.getLastRow();
  const lastCell = lastRow >= 1 ? sheet.getRange(lastRow, 1).getValue() : '';
  let statsRow;
  if (lastRow >= 1 && String(lastCell).indexOf('Stats') === 0) {
    statsRow = lastRow;
  } else {
    statsRow = lastRow + 2;
  }
  sheet.getRange(statsRow, 1, statsRow, 2).merge();
  sheet.getRange(statsRow, 1).setValue('Stats: Pending ' + pending + ' | Approved ' + approved + ' | Rejected ' + rejected).setFontWeight('bold');
  SpreadsheetApp.getUi().alert('Dashboard stats refreshed.');
}

/**
 * onOpen: Add custom menu.
 */
function onOpen() {
  const ui = SpreadsheetApp.getUi();
  ui.createMenu('KYC/KYB Tools')
    .addItem('Clear All & Retry Test', 'clearAllAndRetryTest')
    .addSeparator()
    .addItem('Process New Documents Now', 'processNewDocuments')
    .addItem('Process Test Folder (Luis Otavio)', 'processTestFolder')
    .addItem('Setup Dashboard Tabs', 'setupDashboard')
    .addSeparator()
    .addItem('Reset Processed List (Retry Failed)', 'resetProcessedList')
    .addSeparator()
    .addItem('Install Auto-Trigger', 'installTrigger')
    .addItem('Remove Auto-Trigger', 'removeTrigger')
    .addItem('Remove All Triggers (Stop Everything)', 'removeAllTriggers')
    .addSeparator()
    .addItem('Refresh Dashboard Stats', 'refreshDashboardStats')
    .addToUi();
}
