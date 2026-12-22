const assert = require('assert');
const {
  sanitizeSpreadsheetCell,
  buildCsvBuffer,
  buildXlsxBuffer,
  buildPdfBuffer,
} = require('../src/utils/exportFormatters');

function runUnitTests() {
  // 1. Formula injection protection
  assert.strictEqual(sanitizeSpreadsheetCell('=CMD("calc")'), '\'=CMD("calc")');
  assert.strictEqual(sanitizeSpreadsheetCell('+1+1'), '\'+1+1');
  assert.strictEqual(sanitizeSpreadsheetCell('-10'), '\'-10');
  assert.strictEqual(sanitizeSpreadsheetCell('@SUM(A1)'), '\'@SUM(A1)');
  assert.strictEqual(sanitizeSpreadsheetCell('Normal Text'), 'Normal Text');

  const meta = {
    title: 'CTMS Test Export',
    generatedAt: '2026-12-21T12:00:00Z',
    filtersSummary: 'from=2026-12-01, to=2026-12-21',
    rows: [
      { route_code: 'R-01', passenger_name: '=EvilFormula', boarded: 12 },
      { route_code: 'R-02', passenger_name: 'Alice', boarded: 8 },
    ],
  };

  // 2. CSV export
  const csv = buildCsvBuffer(meta).toString('utf8');
  assert.ok(csv.includes('CTMS Test Export'));
  assert.ok(csv.includes("'=EvilFormula"));

  // 3. XLSX export (PKZIP header 0x50 0x4B)
  const xlsx = buildXlsxBuffer(meta);
  assert.strictEqual(xlsx[0], 0x50);
  assert.strictEqual(xlsx[1], 0x4b);
  assert.ok(xlsx.length > 200);

  // 4. PDF export (%PDF-1.4 header & %%EOF trailer)
  const pdf = buildPdfBuffer(meta).toString('ascii');
  assert.ok(pdf.startsWith('%PDF-1.4'));
  assert.ok(pdf.trimEnd().endsWith('%%EOF'));

  console.log('[PASS] All CSV/XLSX/PDF export & formula-sanitization unit tests passed.');
}

runUnitTests();
