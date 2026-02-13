/**
 * 03_DocumentExtractor.gs
 * Extracts text from PDF, DOCX, and images using Google Drive's built-in OCR.
 */

/**
 * Extract text from a Drive file (PDF, DOCX, JPG, PNG).
 * @param {string} fileId - Google Drive file ID
 * @returns {string} Extracted text or empty string
 */
function extractTextFromFile(fileId) {
  const file = DriveApp.getFileById(fileId);
  const mimeType = file.getMimeType();
  const name = file.getName();

  if (mimeType === MimeType.PDF) {
    return extractTextFromPdf(fileId);
  }
  if (mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
    return extractTextFromDocx(fileId);
  }
  if (mimeType === MimeType.JPEG || mimeType === MimeType.PNG || mimeType === MimeType.GIF) {
    return extractTextFromImage(fileId);
  }

  console.warn('Unsupported type: ' + mimeType + ' for ' + name);
  return '';
}

/**
 * PDF: Convert to Google Doc via Drive API with OCR. Use SOURCE mimeType (PDF), not target.
 */
function extractTextFromPdf(fileId) {
  var file = DriveApp.getFileById(fileId);
  var pdfBlob = file.getBlob();
  pdfBlob.setContentType(MimeType.PDF);
  var resource = {
    title: file.getName().replace(/\.pdf$/i, '') + '_temp_pdf_extract',
    mimeType: MimeType.PDF
  };

  var docFile = Drive.Files.insert(resource, pdfBlob, { ocr: true, ocrLanguage: 'en', convert: true });
  const doc = DocumentApp.openById(docFile.id);
  const text = doc.getBody().getText();
  DriveApp.getFileById(docFile.id).setTrashed(true);
  return text;
}

/**
 * DOCX: Convert to Google Docs and extract text.
 */
function extractTextFromDocx(fileId) {
  const file = DriveApp.getFileById(fileId);
  const blob = file.getBlob();
  const resource = {
    title: file.getName().replace(/\.docx$/i, '') + '_temp_docx_extract',
    mimeType: MimeType.GOOGLE_DOCS,
    parents: [{ id: file.getParents().next().getId() }]
  };

  const docFile = Drive.Files.insert(resource, blob, { convert: true });
  const doc = DocumentApp.openById(docFile.id);
  const text = doc.getBody().getText();
  DriveApp.getFileById(docFile.id).setTrashed(true);
  return text;
}

/**
 * Image: Use source mimeType with OCR - Drive creates a Doc with extracted text.
 */
function extractTextFromImage(fileId) {
  var file = DriveApp.getFileById(fileId);
  var blob = file.getBlob();
  var resource = {
    title: file.getName().replace(/\.(jpg|jpeg|png|gif)$/i, '') + '_temp_img_extract',
    mimeType: file.getMimeType()
  };

  var docFile = Drive.Files.insert(resource, blob, { ocr: true, ocrLanguage: 'en', convert: true });
  const doc = DocumentApp.openById(docFile.id);
  const text = doc.getBody().getText();
  DriveApp.getFileById(docFile.id).setTrashed(true);
  return text;
}
