const mysql = require('mysql2/promise');
const nodemailer = require('nodemailer');

function formatNumber(value) {
  return new Intl.NumberFormat('en-US').format(Number(value || 0));
}

function formatPct(value) {
  return `${Number(value || 0).toFixed(2)}%`;
}

function formatDecimal(value, digits = 2) {
  return Number(value || 0).toFixed(digits);
}

function formatDateTime(value, timezone) {
  if (!value) {
    return 'n/a';
  }

  return new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function buildTable(headers, rows) {
  const headerHtml = headers.map((header) => `<th>${escapeHtml(header)}</th>`).join('');
  const bodyHtml = rows.length
    ? rows.map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`).join('')
    : `<tr><td colspan="${headers.length}">No data</td></tr>`;

  return `
    <table>
      <thead><tr>${headerHtml}</tr></thead>
      <tbody>${bodyHtml}</tbody>
    </table>
  `;
}

function buildEmailSubject(emailConfig, timezone) {
  return `${emailConfig.subjectPrefix} ${new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: 'short',
    day: '2-digit',
  }).format(new Date())}`;
}

async function runQuery(connection, sql, params = []) {
  const [rows] = await connection.execute(sql, params);
  return rows;
}

async function timedQuery({ connection, jobId, label, sql, params = [] }) {
  void jobId;
  void label;
  const rows = await runQuery(connection, sql, params);
  return rows;
}

async function createDatabaseConnection(databaseConfig, databasePassword) {
  return mysql.createConnection({
    host: databaseConfig.host,
    port: databaseConfig.port,
    user: databaseConfig.user,
    password: databasePassword,
    database: databaseConfig.name,
  });
}

function createTransport(smtpConfig, smtpPassword) {
  return nodemailer.createTransport({
    host: smtpConfig.host,
    port: smtpConfig.port,
    secure: smtpConfig.secure,
    requireTLS: smtpConfig.requireTls,
    auth: {
      user: smtpConfig.user,
      pass: smtpPassword,
    },
  });
}

async function deliverEmail({ emailConfig, html, smtpConfig, smtpPassword, text, timezone }) {
  const transport = createTransport(smtpConfig, smtpPassword);
  const subject = buildEmailSubject(emailConfig, timezone);
  const info = await transport.sendMail({
    from: emailConfig.from,
    to: emailConfig.to,
    subject,
    text,
    html,
  });

  return {
    subject,
    messageId: info.messageId || null,
    response: info.response || null,
  };
}

module.exports = {
  buildTable,
  createDatabaseConnection,
  deliverEmail,
  escapeHtml,
  formatDateTime,
  formatDecimal,
  formatNumber,
  formatPct,
  timedQuery,
  runQuery,
};
