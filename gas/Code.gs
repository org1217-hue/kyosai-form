/**
 * 徳島県農協職員労働組合 慶弔共済 請求受付（Google Apps Script）
 *
 * 使い方（詳しくは README.md）
 *   1. 新しい Google スプレッドシートを作り、［拡張機能］→［Apps Script］を開く
 *   2. このファイルの内容をすべて貼り付けて保存
 *   3. 関数「setup」を選んで実行（初回は権限の承認が必要）
 *      → シートが作られ、実行ログに「管理キー」が表示されます
 *   4. ［デプロイ］→［新しいデプロイ］→ 種類「ウェブアプリ」
 *        次のユーザーとして実行：自分
 *        アクセスできるユーザー：全員
 *      → 表示された URL（…/exec）を assets/config.js の GAS_URL に貼る
 *
 * スクリプト プロパティ
 *   ADMIN_KEY     事務局ページで一覧読込・状態変更に使う管理キー（setupで自動生成）
 *   FOLDER_ID     添付書類の保存先フォルダID（setupで自動作成）
 *   NOTIFY_EMAIL  新しい請求が届いたときに通知するメールアドレス（任意・カンマ区切り可）
 */

const SHEET_LIST = '請求一覧';
const SHEET_LEDGER = '台帳';
const LIST_HEAD = ['受付番号', '受付日時', '受付日', '入力元', '状態', '部署名', '組合員名', '共済事由', '請求額', '添付書類', '事務局メモ', 'データ(JSON)'];
const LEDGER_HEAD = ['受付番号', '受付日', '部署名', '組合員氏名', 'コード', '共済事由', '支店番号', '支店名', '口座番号', '口座名義', '共済金額', '備考'];
const STATUSES = ['未処理', '支給決定', '振込済', '保留', '不支給'];
const MAX_FILES = 5;
const MAX_FILE_BYTES = 4 * 1024 * 1024;

/* ---------- 初期設定（最初に1回だけ実行） ---------- */
function setup() {
  const ss = SpreadsheetApp.getActive();
  const props = PropertiesService.getScriptProperties();
  ensureSheet_(ss, SHEET_LIST, LIST_HEAD, [16, 15, 10, 9, 8, 18, 12, 22, 9, 30, 20, 40]);
  ensureSheet_(ss, SHEET_LEDGER, LEDGER_HEAD, [16, 10, 18, 12, 6, 14, 8, 9, 10, 12, 10, 22]);
  const ls = ss.getSheetByName(SHEET_LIST);
  ls.getRange('E2:E').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(STATUSES, true).build());
  ss.getSheetByName(SHEET_LEDGER).getRange('I2:I').setNumberFormat('@');
  if (!props.getProperty('ADMIN_KEY')) {
    props.setProperty('ADMIN_KEY', Utilities.getUuid().replace(/-/g, '').slice(0, 16));
  }
  if (!props.getProperty('FOLDER_ID')) {
    const folder = DriveApp.createFolder('慶弔共済_添付書類');
    props.setProperty('FOLDER_ID', folder.getId());
  }
  Logger.log('管理キー（ADMIN_KEY）: ' + props.getProperty('ADMIN_KEY'));
  Logger.log('添付書類フォルダ: https://drive.google.com/drive/folders/' + props.getProperty('FOLDER_ID'));
}

function ensureSheet_(ss, name, head, widths) {
  let sh = ss.getSheetByName(name);
  if (!sh) sh = ss.insertSheet(name);
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold').setBackground('#ddebf7');
    sh.setFrozenRows(1);
    widths.forEach((w, i) => sh.setColumnWidth(i + 1, w * 8));
  }
  return sh;
}

/* ---------- 受付口 ---------- */
function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    switch (body.action) {
      case 'submit': return json_(submit_(body));
      case 'list':   requireKey_(body.key); return json_({ ok: true, records: list_() });
      case 'status': requireKey_(body.key); return json_(setStatus_(body.receiptNo, body.status));
      default:       return json_({ ok: false, error: '不明な操作です。' });
    }
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

function doGet() {
  return json_({ ok: true, message: '慶弔共済 受付用ウェブアプリは稼働しています。' });
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function requireKey_(key) {
  const k = PropertiesService.getScriptProperties().getProperty('ADMIN_KEY');
  if (!k || key !== k) throw new Error('管理キーが正しくありません。');
}

/* ---------- 請求の登録 ---------- */
function submit_(body) {
  const r = body.record || {};
  const isAdmin = !!body.key;
  if (isAdmin) requireKey_(body.key);
  if (r.honeypot) return { ok: true, receiptNo: 'KC-0' };           // ボット対策（黙って捨てる）
  if (!r.name || !r.dept || !Array.isArray(r.types) || !r.types.length) throw new Error('必須項目が不足しています。');

  r.source = isAdmin ? (r.source || 'admin') : 'web';
  r.status = isAdmin ? (r.status || '未処理') : '未処理';
  if (!isAdmin) r.submittedAt = new Date().toISOString();         // WEB請求の受付日時はサーバー時刻
  delete r.honeypot;

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const ss = SpreadsheetApp.getActive();
    const ls = ss.getSheetByName(SHEET_LIST) || ensureSheet_(ss, SHEET_LIST, LIST_HEAD, LIST_HEAD.map(() => 12));
    const lg = ss.getSheetByName(SHEET_LEDGER) || ensureSheet_(ss, SHEET_LEDGER, LEDGER_HEAD, LEDGER_HEAD.map(() => 12));

    // 受付番号の重複防止
    let no = String(r.receiptNo || '').replace(/[^\w-]/g, '') || ('KC-' + Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyyMMdd-HHmmss'));
    const existing = ls.getLastRow() > 1 ? ls.getRange(2, 1, ls.getLastRow() - 1, 1).getValues().map((x) => String(x[0])) : [];
    if (existing.indexOf(no) >= 0) {
      if (isAdmin) return { ok: true, receiptNo: no, duplicate: true };  // 端末からの再送は重複登録しない
      no = no + '-' + Math.floor(Math.random() * 900 + 100);
    }
    r.receiptNo = no;

    // 添付書類 → Google ドライブ
    r.attachments = saveFiles_(no, r.attachments || []);

    const recvAt = new Date(r.submittedAt || new Date());
    const recvDay = r.receivedDate || Utilities.formatDate(recvAt, 'Asia/Tokyo', 'yyyy-MM-dd');
    const ledger = (body.ledger || []).filter((x) => x && x.code);
    const total = ledger.reduce((s, x) => s + (Number(x.amount) || 0), 0);
    const typesLabel = Array.from(new Set(ledger.map((x) => x.label))).join('・');

    ls.appendRow([
      no, recvAt, recvDay, r.source === 'web' ? 'WEB請求' : '事務局入力', r.status,
      r.dept, r.name, typesLabel, total,
      r.attachments.map((a) => a.url || a.name).join('\n'), '', JSON.stringify(r),
    ]);
    ls.getRange(ls.getLastRow(), 2).setNumberFormat('yyyy/MM/dd HH:mm');

    if (ledger.length) {
      const rows = ledger.map((x) => [no, recvDay, x.dept, x.name, x.code, x.label, x.branchCode, x.branchName, String(x.account || ''), x.accountName, x.amount, x.note || '']);
      const start = lg.getLastRow() + 1;
      lg.getRange(start, 9, rows.length, 1).setNumberFormat('@');
      lg.getRange(start, 1, rows.length, rows[0].length).setValues(rows);
    }

    notify_(r, typesLabel, total);
    return { ok: true, receiptNo: no, attachments: r.attachments.map((a) => ({ name: a.name })) };
  } finally {
    lock.releaseLock();
  }
}

function saveFiles_(no, files) {
  if (!files.length) return [];
  if (files.length > MAX_FILES) throw new Error('添付できるファイルは' + MAX_FILES + '件までです。');
  const out = [];
  let folder = null;
  files.forEach((f) => {
    if (!f || !f.data) { if (f && f.name) out.push({ name: f.name }); return; }
    const bytes = Utilities.base64Decode(f.data);
    if (bytes.length > MAX_FILE_BYTES) throw new Error('「' + f.name + '」が4MBを超えています。');
    const mime = String(f.mimeType || '');
    if (!/^image\//.test(mime) && mime !== 'application/pdf') throw new Error('添付できるのは画像またはPDFのみです。');
    if (!folder) {
      const id = PropertiesService.getScriptProperties().getProperty('FOLDER_ID');
      folder = id ? DriveApp.getFolderById(id) : DriveApp.getRootFolder();
    }
    const file = folder.createFile(Utilities.newBlob(bytes, mime, no + '_' + String(f.name).replace(/[\\/:*?"<>|]/g, '_')));
    out.push({ name: f.name, url: file.getUrl() });
  });
  return out;
}

function notify_(r, typesLabel, total) {
  const to = PropertiesService.getScriptProperties().getProperty('NOTIFY_EMAIL');
  if (!to || r.source !== 'web') return;
  try {
    // 口座番号などはメールに載せない
    MailApp.sendEmail(to, '【慶弔共済】新しい請求 ' + r.receiptNo,
      '慶弔共済の請求がWEBから届きました。\n\n' +
      '受付番号：' + r.receiptNo + '\n部署名：' + r.dept + '\n組合員名：' + r.name + '\n共済事由：' + typesLabel +
      '\n請求額：' + total.toLocaleString() + '円\n添付書類：' + (r.attachments || []).length + '件\n\n' +
      '詳細はスプレッドシートまたは事務局ページで確認してください。\n' + SpreadsheetApp.getActive().getUrl());
  } catch (e) { /* 通知失敗は受付に影響させない */ }
}

/* ---------- 一覧（事務局ページ用） ---------- */
function list_() {
  const sh = SpreadsheetApp.getActive().getSheetByName(SHEET_LIST);
  if (!sh || sh.getLastRow() < 2) return [];
  const vals = sh.getRange(2, 1, sh.getLastRow() - 1, LIST_HEAD.length).getValues();
  const out = [];
  vals.forEach((v) => {
    let r;
    try { r = JSON.parse(v[11]); } catch (e) { return; }
    r.receiptNo = String(v[0]);
    r.status = v[4] || '未処理';
    r.adminMemo = v[10] || '';
    out.push(r);
  });
  return out;
}

function setStatus_(no, status) {
  if (STATUSES.indexOf(status) < 0) throw new Error('状態の値が不正です。');
  const sh = SpreadsheetApp.getActive().getSheetByName(SHEET_LIST);
  const ids = sh.getRange(2, 1, Math.max(sh.getLastRow() - 1, 1), 1).getValues();
  for (let i = 0; i < ids.length; i++) {
    if (String(ids[i][0]) === String(no)) {
      sh.getRange(i + 2, 5).setValue(status);
      return { ok: true };
    }
  }
  throw new Error('受付番号が見つかりません。');
}
