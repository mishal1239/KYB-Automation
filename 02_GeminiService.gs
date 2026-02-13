/**
 * 02_GeminiService.gs
 * Calls Gemini API for KYB analysis. AI double-checks documents against Corporate KYB requirements.
 * Requirements basis: Corporate KYB Documentation Request (see KYB_REQUIREMENTS below).
 */

var KYB_REQUIREMENTS = [
  'Basic Company Information: business activity, website, average spend/month, spend type',
  'Email address',
  'Legal business name',
  'Other business names (DBAs) - if applicable',
  'Primary business HQ address (no PO Boxes)',
  'Federal Tax ID/EIN or company registration ID',
  'Ownership structure (sole proprietorship, subsidiary, etc.)',
  'Control persons count (CP = >50% influence)',
  'UBO count (UBO = >25% equity)',
  'Certificate of Incorporation/Organization/Formation',
  'Proof of Corporate Address - lease or utility bill within 3 months',
  'Certificate of Good Standing - dated within 90 days',
  'Tax ID docs (W-9, SS-4) or corporate registry',
  'Shareholding structure / shareholder register',
  'AML/FCC program documentation - if applicable',
  'Authorization Statement / Director Register',
  'Passport for all UBOs and control persons',
  'Proof of address for all UBOs and control persons'
];

var KYC_ANALYSIS_PROMPT = 'You are a Corporate KYB compliance analyst. Your job is to DOUBLE-CHECK the document against the required Corporate KYB documentation standards. ' +
  'REQUIREMENTS TO VERIFY AGAINST: ' + KYB_REQUIREMENTS.join('; ') + '. ' +
  'Analyze the document text and return ONLY valid JSON with this exact structure (no markdown, no code blocks): ' +
  '{ "doc_type": "CERTIFICATE_INCORPORATION|UTILITY_BILL|LEASE|PASSPORT|ID_CARD|TAX_DOCUMENT|SHAREHOLDER_REGISTER|AML_PROGRAM|AUTHORIZATION_STATEMENT|OTHER", ' +
  '"language": "ISO 639-1 code", ' +
  '"entities": { "legal_business_name": "", "email": "", "address": "", "country": "", "tax_id_ein": "", "ownership_structure": "", "control_persons_count": "", "ubo_count": "" }, ' +
  '"kyb_compliance_check": { "requirements_met": ["list items from doc"], "requirements_missing": ["list gaps"], "po_box_detected": false, "document_date_valid": true, "within_90_days": true, "ai_double_check_notes": "2-3 sentences" }, ' +
  '"risk_flags": [{ "category": "EXPIRED_DOCUMENT|PO_BOX_ADDRESS|DATA_MISMATCH|MISSING_REQUIRED_FIELD|OUT_OF_DATE|INCOMPLETE", "severity": "low|medium|high|critical", "description": "", "field_reference": "" }], ' +
  '"overall_risk": "low|medium|high|critical", ' +
  '"translation": "English translation if needed", ' +
  '"summary": "2-3 sentence summary", ' +
  '"confidence": 0.0 to 1.0 }';

/**
 * Calls Gemini API and returns parsed KYC analysis.
 * @param {string} documentText - Raw text extracted from the document
 * @returns {Object} Parsed JSON analysis or null on failure
 */
function analyzeDocumentWithGemini(documentText) {
  var apiKey = PropertiesService.getScriptProperties().getProperty('GeminiKey');
  if (!apiKey) {
    console.error('GeminiKey script property not set. Add it in Project Settings > Script Properties.');
    return null;
  }

  var url = 'https://generativelanguage.googleapis.com/v1/models/' + CONFIG.GEMINI_MODEL + ':generateContent?key=' + apiKey;

  const payload = {
    contents: [{
      parts: [{
        text: KYC_ANALYSIS_PROMPT + '\n\n--- DOCUMENT TEXT ---\n\n' + documentText.substring(0, 900000)
      }]
    }],
    generationConfig: {
      temperature: 0.2,
      maxOutputTokens: 8192
    }
  };

  var options = {
    method: 'post',
    contentType: 'application/json',
    muteHttpExceptions: true,
    payload: JSON.stringify(payload)
  };

  var maxAttempts = 2;
  for (var attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      var response = UrlFetchApp.fetch(url, options);
      var json = JSON.parse(response.getContentText());

      if (json.error) {
        var errMsg = json.error.message || JSON.stringify(json.error);
        var isQuota = /quota|rate limit|resource exhausted|429/i.test(errMsg);
        var retryMatch = errMsg.match(/Please retry in (\d+(?:\.\d+)?)\s*s/i);
        var waitSec = retryMatch ? Math.ceil(parseFloat(retryMatch[1])) + 5 : 60;
        if (isQuota && attempt === 0 && waitSec <= 55) {
          console.log('Quota exceeded. Waiting ' + waitSec + 's then retrying once...');
          Utilities.sleep(waitSec * 1000);
          continue;
        }
        console.error('Gemini API error:', errMsg);
        return { error: errMsg };
      }

      var text = json.candidates && json.candidates[0] && json.candidates[0].content
        ? json.candidates[0].content.parts[0].text
        : null;

      if (!text) return { error: 'No response text from Gemini' };
      var cleanText = text.trim();
      var jsonMatch = cleanText.match(/```(?:json)?\s*([\s\S]*?)```/);
      if (jsonMatch) cleanText = jsonMatch[1].trim();
      try {
        return JSON.parse(cleanText);
      } catch (parseErr) {
        return { error: 'JSON parse failed: ' + (parseErr.message || parseErr.toString()) };
      }
    } catch (e) {
      var errMsg = e.toString ? e.toString() : String(e);
      console.error('Gemini error:', errMsg);
      return { error: errMsg };
    }
  }
  return { error: 'Gemini API quota – will retry on next run' };
}

/**
 * Scan text for emails, URLs, phone numbers using regex.
 * @param {string} text - Document text
 * @returns {Object} { emails: [], urls: [], phones: [] }
 */
function extractContactsFromText(text) {
  const emailRegex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
  const urlRegex = /https?:\/\/[^\s<>"{}|\\^`\[\]]+/gi;
  const phoneRegex = /(?:\+?[\d\s\-()]{10,20}|\(\d{2,4}\)[\s\-]?\d{3,}[\s\-]?\d{3,})/g;

  const emails = (text.match(emailRegex) || [])
    .map(function (e) { return e.toLowerCase(); })
    .filter(function (v, i, a) { return a.indexOf(v) === i; });

  const urls = (text.match(urlRegex) || [])
    .filter(function (v, i, a) { return a.indexOf(v) === i; });

  const phones = (text.match(phoneRegex) || [])
    .map(function (p) { return p.replace(/\s+/g, ' ').trim(); })
    .filter(function (v, i, a) { return a.indexOf(v) === i; });

  return { emails: emails, urls: urls, phones: phones };
}
