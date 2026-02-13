# Westy - KYC/KYB Document Review Module

A Google Apps Script application that turns a Google Sheet into a KYC/KYB compliance dashboard. Drop documents into a Drive folder — the system extracts text, translates, assesses risk, and logs results across six dashboard tabs.

## Project Links

- **Spreadsheet**: [Open in Google Sheets](https://docs.google.com/spreadsheets/d/1QBZAKjothSZwLhcOWb--f2OH4CwXcK04mVIRbB0lT_c/edit?gid=0#gid=0)
- **Apps Script Editor**: [Open in Apps Script](https://script.google.com/u/0/home/projects/1awLfr6LcSqgv60rhmtcKb0E1Y7ATpvzFuruLsZclXy-taC42k7Hlk6Hz/edit)

## Quick Setup (After Push)

1. **Edit `00_Config.gs`** — Set these values:
   - `DRIVE_FOLDER_ID` — Create a folder "KYC Documents Intake" in Drive, copy its ID from the URL
   - `GEMINI_API_KEY` — Get from [aistudio.google.com](https://aistudio.google.com) → Get API Key → Create API Key

2. **Enable Google Drive API** — In Apps Script: Project Settings (gear) → Google Services → Add "Google Drive API"

3. **Run Setup** — In Apps Script: select `setupDashboard` → Run. Approve permissions.

4. **Install Auto-Trigger** — Select `installTrigger` → Run (processes every 15 minutes)

## Script Files

| File | Purpose |
|------|---------|
| 00_Config.gs | IDs, API key, settings |
| 01_SetupSheets.gs | Creates 6 dashboard tabs |
| 02_GeminiService.gs | Gemini AI for translation, entities, risk |
| 03_DocumentExtractor.gs | PDF, DOCX, image text extraction |
| 05_Processor.gs | Main pipeline, menu, triggers |

## Dashboard Tabs

📋 Submission Log | 👤 Extracted Entities | 📧 Emails & Websites  
🚩 Risk Flags | 🌐 Translations | ✅ Review Workflow  

## Deploy (Standard Command)

After editing code, push to Apps Script:

```powershell
npm run push
```

## Other Commands

```powershell
npm run pull    # Download from Apps Script
npm run open    # Open in browser
npm run login   # Re-authenticate
```

## Supported File Types

PDF, DOCX, JPG, PNG — up to 20MB per file.
