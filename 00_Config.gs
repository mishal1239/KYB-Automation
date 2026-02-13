/**
 * 00_Config.gs
 * Central configuration for KYC/KYB Document Review Module
 * Edit these values before running the module.
 *
 * GEMINI API KEY: Store as script property "GeminiKey".
 * Set in Apps Script: Project Settings (gear) > Script Properties > Add row: GeminiKey | your-api-key
 */

const CONFIG = {
  /** Google Drive folder ID where documents are dropped for intake */
  DRIVE_FOLDER_ID: '1guKksuSyFGOFV5ebRQFxYdIkjYn0m0vP',

  /** Spreadsheet ID (between /d/ and /edit in the sheet URL) */
  SPREADSHEET_ID: '1QBZAKjothSZwLhcOWb--f2OH4CwXcK04mVIRbB0lT_c',

  /** Model: gemini-2.5-flash-lite (15 RPM free tier) or gemini-2.5-flash (10 RPM). */
  GEMINI_MODEL: 'gemini-2.5-flash-lite',

  /** Max file size in MB */
  MAX_FILE_SIZE_MB: 20,

  /** Email to receive risk alerts. Leave empty to disable. */
  NOTIFY_EMAIL: '',

  /** Risk levels that trigger email: medium, high, critical */
  NOTIFY_ON_RISK: ['high', 'critical'],

  /** Test folder: name inside intake, OR direct folder ID if path differs (e.g. shared drive). */
  TEST_FOLDER_NAME: 'Luis Otavio',
  /** Optional: Luis Otavio folder ID. Set if name lookup fails (e.g. KYB Automator > Intake > Luis Otavio). */
  TEST_FOLDER_ID: '',

  /** Delay in ms between files. 8000 = 8 sec (~7 req/min, under 15 RPM free tier). */
  DELAY_BETWEEN_FILES_MS: 8000,

  /** Max files per run. Trigger runs every 5 min – processes 4 per run. */
  MAX_FILES_PER_RUN: 4,

  /** If true, auto-trigger processes Test Folder (Luis Otavio). Otherwise processes intake root. */
  TRIGGER_RUNS_TEST_FOLDER: true,
};
